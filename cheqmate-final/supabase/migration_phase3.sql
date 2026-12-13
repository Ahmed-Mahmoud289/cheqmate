-- ============================================================================
-- CheqMate — Phase 3 Migration:
--   1. WhatsApp Phone on Profiles (for direct targeted payment reminders)
--   2. Cloud-Synced Saved Bills & Multi-Bill Group Ledger ("Sahel Vibes" Mode)
-- Safe to run on top of schema.sql + migration_friends.sql!
-- Paste into Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Add WhatsApp Phone column to profiles
alter table public.profiles
  add column if not exists whatsapp_phone text
  check (whatsapp_phone is null or char_length(whatsapp_phone) <= 25);

-- Update signup trigger to capture whatsapp_phone from user metadata
create or replace function public.handle_new_user()
returns trigger as $$
declare
  v_uname text;
  v_wa text;
begin
  v_uname := nullif(lower(trim(coalesce(new.raw_user_meta_data->>'username', ''))), '');
  v_wa := nullif(trim(coalesce(new.raw_user_meta_data->>'whatsapp_phone', '')), '');
  insert into public.profiles (id, full_name, username, whatsapp_phone, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.email, 'CheqMate User'), 100),
    left(v_uname, 30),
    left(v_wa, 25),
    left(new.raw_user_meta_data->>'avatar_url', 500)
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

-- Update get_my_social_data() so mutualFriends includes whatsappPhone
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
    'vodafoneCash', p.vodafone_cash,
    'whatsappPhone', p.whatsapp_phone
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

-- 2. Cloud-Synced Saved Bills & Group Ledger Table (lightweight JSON, no images)
create table if not exists public.saved_bills (
  id text primary key check (char_length(id) between 3 and 80),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  group_id uuid references public.groups(id) on delete set null,
  group_name text not null default '' check (char_length(group_name) <= 100),
  restaurant_name text not null default '' check (char_length(restaurant_name) <= 120),
  grand_total numeric(10,2) not null default 0,
  my_share numeric(10,2) not null default 0,
  people text[] not null default '{}',
  receipt_json jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_saved_bills_owner on public.saved_bills (owner_id, created_at desc);
create index if not exists idx_saved_bills_group on public.saved_bills (group_id, created_at desc);

alter table public.saved_bills enable row level security;

drop policy if exists "saved_bills_select_own_or_group" on public.saved_bills;
create policy "saved_bills_select_own_or_group" on public.saved_bills
  for select using (
    auth.uid() = owner_id
    or (
      group_id is not null and (
        group_id in (select id from public.groups where created_by = auth.uid())
        or group_id in (select group_id from public.group_members where user_id = auth.uid())
      )
    )
  );

drop policy if exists "saved_bills_insert_own" on public.saved_bills;
create policy "saved_bills_insert_own" on public.saved_bills
  for insert with check (
    auth.uid() = owner_id
    and (
      group_id is null
      or group_id in (select id from public.groups where created_by = auth.uid())
      or group_id in (select group_id from public.group_members where user_id = auth.uid())
    )
  );

drop policy if exists "saved_bills_update_own_or_group_owner" on public.saved_bills;
create policy "saved_bills_update_own_or_group_owner" on public.saved_bills
  for update using (
    auth.uid() = owner_id
    or (group_id is not null and group_id in (select id from public.groups where created_by = auth.uid()))
  );

drop policy if exists "saved_bills_delete_own_or_group_owner" on public.saved_bills;
create policy "saved_bills_delete_own_or_group_owner" on public.saved_bills
  for delete using (
    auth.uid() = owner_id
    or (group_id is not null and group_id in (select id from public.groups where created_by = auth.uid()))
  );
