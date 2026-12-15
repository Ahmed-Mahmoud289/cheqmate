-- ============================================================================
-- CheqMate — Phase 3 Complete Cloud Sync Migration (Safe & Idempotent!)
-- Fixes:
--   1. Full cross-device sync (Profile + WhatsApp + Saved Contacts + Bills)
--   2. Shared Group Bills visible to ALL group members via SECURITY DEFINER RPC
--   3. Live Realtime updates when any member adds a bill to a group
-- Paste into Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Add WhatsApp Phone column to profiles
alter table public.profiles
  add column if not exists whatsapp_phone text
  check (whatsapp_phone is null or char_length(whatsapp_phone) <= 25);

-- Update signup trigger to capture username + whatsapp_phone from metadata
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

-- Update get_my_social_data() so mutualFriends includes whatsappPhone & profile includes whatsapp_phone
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

-- 2. Cloud-Synced Saved Bills & Shared Group Ledger Table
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

-- 3. SECURITY DEFINER RPC: Fetch ALL bills I own OR bills in ANY group I belong to!
-- Avoids RLS cross-table issues so EVERY group member sees EVERY bill added to the group!
create or replace function public.get_my_bills()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_res jsonb;
begin
  if v_uid is null then
    return '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', sb.id,
    'groupId', sb.group_id,
    'grandTotal', sb.grand_total,
    'myShare', sb.my_share,
    'people', sb.people,
    'receipt', sb.receipt_json,
    'createdAt', sb.created_at
  ) order by sb.created_at desc), '[]'::jsonb)
  into v_res
  from public.saved_bills sb
  where sb.owner_id = v_uid
     or (
       sb.group_id is not null and (
         sb.group_id in (select g.id from public.groups g where g.created_by = v_uid)
         or sb.group_id in (select gm.group_id from public.group_members gm where gm.user_id = v_uid)
       )
     );

  return v_res;
end;
$$;

-- 4. SECURITY DEFINER RPC: Save/Update a bill (personal or shared group bill)
create or replace function public.save_cloud_bill(
  p_id text,
  p_group_id uuid,
  p_group_name text,
  p_restaurant_name text,
  p_grand_total numeric,
  p_my_share numeric,
  p_people text[],
  p_receipt_json jsonb,
  p_created_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_can_access boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  -- If linked to a group, verify caller is the creator OR a member of that group
  if p_group_id is not null then
    select exists (
      select 1 from public.groups where id = p_group_id and created_by = v_uid
      union all
      select 1 from public.group_members where group_id = p_group_id and user_id = v_uid
    ) into v_can_access;

    if not v_can_access then
      return jsonb_build_object('ok', false, 'error', 'Not a member of this group');
    end if;
  end if;

  insert into public.saved_bills (
    id, owner_id, group_id, group_name, restaurant_name,
    grand_total, my_share, people, receipt_json, created_at, updated_at
  )
  values (
    left(p_id, 80), v_uid, p_group_id, left(coalesce(p_group_name, ''), 100),
    left(coalesce(p_restaurant_name, 'Dinner Split'), 120),
    coalesce(p_grand_total, 0), coalesce(p_my_share, 0),
    coalesce(p_people, '{}'), p_receipt_json, coalesce(p_created_at, now()), now()
  )
  on conflict (id) do update set
    group_id = excluded.group_id,
    group_name = excluded.group_name,
    restaurant_name = excluded.restaurant_name,
    grand_total = excluded.grand_total,
    my_share = excluded.my_share,
    people = excluded.people,
    receipt_json = excluded.receipt_json,
    updated_at = now()
  where saved_bills.owner_id = v_uid
     or (
       saved_bills.group_id is not null and (
         saved_bills.group_id in (select id from public.groups where created_by = v_uid)
         or saved_bills.group_id in (select group_id from public.group_members where user_id = v_uid)
       )
     );

  return jsonb_build_object('ok', true);
end;
$$;

-- 5. SECURITY DEFINER RPC: Delete a bill I own (or created the group for)
create or replace function public.delete_cloud_bill(p_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  delete from public.saved_bills
  where id = p_id
    and (
      owner_id = v_uid
      or (group_id is not null and group_id in (select id from public.groups where created_by = v_uid))
    );

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.get_my_bills() to authenticated;
grant execute on function public.save_cloud_bill(text, uuid, text, text, numeric, numeric, text[], jsonb, timestamptz) to authenticated;
grant execute on function public.delete_cloud_bill(text) to authenticated;

-- 6. SECURITY DEFINER RPC: Save my own profile (Full Name, InstaPay, Vodafone Cash, WhatsApp)
-- Guaranteed to save reliably so all mutual friends immediately see your payment & WhatsApp details!
create or replace function public.save_my_profile(
  p_full_name text,
  p_instapay text,
  p_vodafone text,
  p_whatsapp text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  insert into public.profiles (id, full_name, instapay_handle, vodafone_cash, whatsapp_phone, updated_at)
  values (
    v_uid,
    left(trim(coalesce(p_full_name, '')), 100),
    nullif(left(trim(coalesce(p_instapay, '')), 80), ''),
    nullif(left(trim(coalesce(p_vodafone, '')), 30), ''),
    nullif(left(trim(coalesce(p_whatsapp, '')), 25), ''),
    now()
  )
  on conflict (id) do update set
    full_name = case when trim(coalesce(p_full_name, '')) <> '' then left(trim(p_full_name), 100) else profiles.full_name end,
    instapay_handle = nullif(left(trim(coalesce(p_instapay, '')), 80), ''),
    vodafone_cash = nullif(left(trim(coalesce(p_vodafone, '')), 30), ''),
    whatsapp_phone = nullif(left(trim(coalesce(p_whatsapp, '')), 25), ''),
    updated_at = now();

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.save_my_profile(text, text, text, text) to authenticated;

-- Safe Realtime registration for saved_bills & profiles (won't error if already added!)
do $$
begin
  alter publication supabase_realtime add table public.saved_bills;
exception when duplicate_object then
  null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then
  null;
end $$;
