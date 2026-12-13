-- ============================================================================
-- CheqMate — Unique Usernames, Mutual Friend Requests & Shared Groups Migration
-- Paste into Supabase Dashboard -> SQL Editor -> Run
-- Safe to run on top of existing schema.sql!
-- ============================================================================

-- 1. Add unique case-insensitive username column to profiles
alter table public.profiles
  add column if not exists username text;

create unique index if not exists profiles_username_lower_unique
  on public.profiles (lower(username))
  where username is not null;

-- 2. Friend Requests table (pending / accepted / declined)
create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint no_self_friend check (sender_id <> receiver_id),
  unique (sender_id, receiver_id)
);

alter table public.friend_requests enable row level security;

drop policy if exists "friend_requests_select_own" on public.friend_requests;
create policy "friend_requests_select_own" on public.friend_requests
  for select using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- Allow friends who are added as group_members to also view the shared group
drop policy if exists "groups_select_member" on public.groups;
create policy "groups_select_member" on public.groups
  for select using (
    auth.uid() = created_by
    or id in (select group_id from public.group_members where user_id = auth.uid())
  );

-- 3. Update handle_new_user trigger to store username from signup metadata if provided
create or replace function public.handle_new_user()
returns trigger as $$
declare
  v_uname text;
begin
  v_uname := nullif(lower(trim(coalesce(new.raw_user_meta_data->>'username', ''))), '');
  insert into public.profiles (id, full_name, username, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.email, 'CheqMate User'), 100),
    left(v_uname, 30),
    left(new.raw_user_meta_data->>'avatar_url', 500)
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

-- 4. RPC: Check if a username is available (safe — does not expose user data)
create or replace function public.is_username_available(p_username text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean text;
begin
  v_clean := lower(trim(coalesce(p_username, '')));
  if char_length(v_clean) < 3 or char_length(v_clean) > 30 then
    return false;
  end if;
  return not exists (
    select 1 from public.profiles
    where lower(username) = v_clean
      and id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid)
  );
end;
$$;

-- 5. RPC: Claim or update your own unique username
create or replace function public.set_my_username(p_username text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  v_clean := lower(trim(regexp_replace(coalesce(p_username, ''), '[^a-zA-Z0-9_.\u0600-\u06FF]', '', 'g')));
  if char_length(v_clean) < 3 or char_length(v_clean) > 30 then
    return jsonb_build_object('ok', false, 'error', 'Username must be 3-30 characters');
  end if;

  if exists (select 1 from public.profiles where lower(username) = v_clean and id <> v_uid) then
    return jsonb_build_object('ok', false, 'error', 'USERNAME_TAKEN');
  end if;

  update public.profiles
  set username = v_clean, updated_at = now()
  where id = v_uid;

  return jsonb_build_object('ok', true, 'username', v_clean);
end;
$$;

-- 6. RPC: Send a friend request by exact username
create or replace function public.send_friend_request(p_target_username text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_clean text;
  v_target record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Sign in first');
  end if;

  v_clean := lower(trim(regexp_replace(coalesce(p_target_username, ''), '^@', '')));
  if v_clean = '' then
    return jsonb_build_object('ok', false, 'error', 'Enter a username');
  end if;

  select id, full_name, username into v_target
  from public.profiles
  where lower(username) = v_clean
  limit 1;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'USER_NOT_FOUND');
  end if;

  if v_target.id = v_uid then
    return jsonb_build_object('ok', false, 'error', 'CANNOT_ADD_SELF');
  end if;

  -- Check if already friends or pending in either direction
  if exists (
    select 1 from public.friend_requests
    where ((sender_id = v_uid and receiver_id = v_target.id)
        or (sender_id = v_target.id and receiver_id = v_uid))
      and status in ('pending', 'accepted')
  ) then
    return jsonb_build_object('ok', false, 'error', 'ALREADY_EXISTS');
  end if;

  insert into public.friend_requests (sender_id, receiver_id, status)
  values (v_uid, v_target.id, 'pending')
  on conflict (sender_id, receiver_id)
  do update set status = 'pending', updated_at = now();

  return jsonb_build_object('ok', true, 'targetName', coalesce(v_target.username, v_target.full_name));
end;
$$;

-- 7. RPC: Accept or decline an incoming friend request
create or replace function public.respond_friend_request(p_request_id uuid, p_accept boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_req record;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  select * into v_req
  from public.friend_requests
  where id = p_request_id and receiver_id = v_uid and status = 'pending';

  if not found then
    return jsonb_build_object('ok', false, 'error', 'Request not found');
  end if;

  update public.friend_requests
  set status = case when p_accept then 'accepted' else 'declined' end,
      updated_at = now()
  where id = p_request_id;

  return jsonb_build_object('ok', true, 'status', case when p_accept then 'accepted' else 'declined' end);
end;
$$;

-- 8. RPC: Fetch my profile, incoming/outgoing friend requests, mutual friends, and shared groups
create or replace function public.get_my_social_data()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile jsonb;
  v_incoming jsonb;
  v_outgoing jsonb;
  v_friends jsonb;
  v_groups jsonb;
begin
  if v_uid is null then
    return null;
  end if;

  select to_jsonb(p) into v_profile from public.profiles p where p.id = v_uid;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', fr.id,
    'senderId', fr.sender_id,
    'senderName', p.full_name,
    'senderUsername', p.username,
    'createdAt', fr.created_at
  ) order by fr.created_at desc), '[]'::jsonb)
  into v_incoming
  from public.friend_requests fr
  join public.profiles p on p.id = fr.sender_id
  where fr.receiver_id = v_uid and fr.status = 'pending';

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', fr.id,
    'receiverUsername', p.username,
    'receiverName', p.full_name,
    'createdAt', fr.created_at
  ) order by fr.created_at desc), '[]'::jsonb)
  into v_outgoing
  from public.friend_requests fr
  join public.profiles p on p.id = fr.receiver_id
  where fr.sender_id = v_uid and fr.status = 'pending';

  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', p.id,
    'name', p.full_name,
    'username', p.username,
    'instapay', p.instapay_handle,
    'vodafoneCash', p.vodafone_cash
  ) order by p.username), '[]'::jsonb)
  into v_friends
  from public.friend_requests fr
  join public.profiles p on p.id = case when fr.sender_id = v_uid then fr.receiver_id else fr.sender_id end
  where (fr.sender_id = v_uid or fr.receiver_id = v_uid) and fr.status = 'accepted';

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id,
    'name', g.name,
    'inviteCode', g.invite_code,
    'createdBy', g.created_by,
    'members', coalesce((
      select jsonb_agg(gm.display_name order by gm.joined_at)
      from public.group_members gm
      where gm.group_id = g.id
    ), '[]'::jsonb)
  ) order by g.created_at desc), '[]'::jsonb)
  into v_groups
  from public.groups g
  where g.created_by = v_uid
     or g.id in (select group_id from public.group_members where user_id = v_uid);

  return jsonb_build_object(
    'profile', v_profile,
    'incomingRequests', v_incoming,
    'outgoingRequests', v_outgoing,
    'mutualFriends', v_friends,
    'sharedGroups', v_groups
  );
end;
$$;

-- 9. RPC: Create a shared group with mutual friends (so all added friends see it!)
create or replace function public.create_shared_group(
  p_name text,
  p_member_names text[],
  p_friend_user_ids uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_group_id uuid;
  v_my_name text;
  v_fid uuid;
  v_fname text;
  v_mname text;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  select coalesce(nullif(username, ''), nullif(full_name, ''), 'Me') into v_my_name
  from public.profiles where id = v_uid;

  insert into public.groups (name, created_by)
  values (left(trim(p_name), 80), v_uid)
  returning id into v_group_id;

  -- Add creator as owner
  insert into public.group_members (group_id, user_id, display_name, role)
  values (v_group_id, v_uid, v_my_name, 'owner');

  -- Add mutual friends by user_id so they see the group in their account too!
  if p_friend_user_ids is not null then
    foreach v_fid in array p_friend_user_ids loop
      if v_fid <> v_uid then
        select coalesce(nullif(username, ''), nullif(full_name, ''), 'Friend') into v_fname
        from public.profiles where id = v_fid;
        if v_fname is not null then
          insert into public.group_members (group_id, user_id, display_name, role)
          values (v_group_id, v_fid, v_fname, 'member');
        end if;
      end if;
    end loop;
  end if;

  -- Add any extra guest names typed manually
  if p_member_names is not null then
    foreach v_mname in array p_member_names loop
      if trim(v_mname) <> '' then
        insert into public.group_members (group_id, user_id, display_name, role)
        values (v_group_id, null, left(trim(v_mname), 60), 'member');
      end if;
    end loop;
  end if;

  return jsonb_build_object('ok', true, 'groupId', v_group_id);
end;
$$;

grant execute on function public.is_username_available(text) to anon, authenticated;
grant execute on function public.set_my_username(text) to authenticated;
grant execute on function public.send_friend_request(text) to authenticated;
grant execute on function public.respond_friend_request(uuid, boolean) to authenticated;
grant execute on function public.get_my_social_data() to authenticated;
grant execute on function public.create_shared_group(text, text[], uuid[]) to authenticated;

-- Enable Realtime on friend_requests & group_members for instant notifications!
alter publication supabase_realtime add table public.friend_requests;
alter publication supabase_realtime add table public.group_members;
