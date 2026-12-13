-- ============================================================================
-- CheqMate — Hardened Production Supabase Schema (RLS + Constraints + RPCs)
-- Paste into Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. User Profiles (Email, Google & Apple Auth)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 100),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  preferred_language text not null default 'en' check (preferred_language in ('en', 'ar')),
  instapay_handle text check (instapay_handle is null or char_length(instapay_handle) <= 80),
  vodafone_cash text check (vodafone_cash is null or char_length(vodafone_cash) <= 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, full_name, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data->>'full_name', new.email, 'CheqMate User'), 100),
    left(new.raw_user_meta_data->>'avatar_url', 500)
  );
  return new;
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Saved Friends / Contacts
create table if not exists public.friends (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  phone text check (phone is null or char_length(phone) <= 30),
  instapay_handle text check (instapay_handle is null or char_length(instapay_handle) <= 80),
  created_at timestamptz not null default now()
);

-- 3. Groups & Invite Links
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  invite_code text unique not null default encode(gen_random_bytes(8), 'hex'),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete set null,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now()
);

-- 4. Bills
create table if not exists public.bills (
  id uuid primary key default gen_random_uuid(),
  share_code text unique not null default encode(gen_random_bytes(8), 'hex'),
  created_by uuid not null references public.profiles(id) on delete cascade,
  group_id uuid references public.groups(id) on delete set null,
  restaurant_name text not null default 'Dinner Split' check (char_length(restaurant_name) <= 120),
  currency text not null default 'EGP' check (currency in ('EGP', 'USD', 'SAR', 'AED', 'EUR', 'GBP')),
  tax numeric(10, 2) not null default 0 check (tax >= 0),
  service_charge numeric(10, 2) not null default 0 check (service_charge >= 0),
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  tip numeric(10, 2) not null default 0 check (tip >= 0),
  discount numeric(10, 2) not null default 0 check (discount >= 0),
  fee_distribution text not null default 'proportional' check (fee_distribution in ('proportional', 'equal')),
  tax_method text not null default 'parallel' check (tax_method in ('parallel', 'compound')),
  split_equally boolean not null default false,
  paid_by_name text check (paid_by_name is null or char_length(paid_by_name) <= 60),
  instapay_handle text check (instapay_handle is null or char_length(instapay_handle) <= 80),
  vodafone_cash text check (vodafone_cash is null or char_length(vodafone_cash) <= 30),
  participants jsonb not null default '[]'::jsonb,
  paid_status jsonb not null default '{}'::jsonb,
  grand_total numeric(10, 2) not null default 0 check (grand_total >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. Bill Items
create table if not exists public.bill_items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  quantity integer not null default 1 check (quantity >= 1 and quantity <= 999),
  price numeric(10, 2) not null default 0 check (price >= 0),
  split_mode text not null default 'equal' check (split_mode in ('equal', 'percentage', 'quantity')),
  assigned_to jsonb not null default '[]'::jsonb,
  percentages jsonb not null default '{}'::jsonb,
  quantities jsonb not null default '{}'::jsonb,
  sort_order integer not null default 0
);

-- ============================================================================
-- Strict Row Level Security (ZERO open table scans!)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.friends enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.bills enable row level security;
alter table public.bill_items enable row level security;

create policy "profiles_select_own" on public.profiles for select using (auth.uid() = id);
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

create policy "friends_own_all" on public.friends for all
  using (auth.uid() = owner_id) with check (auth.uid() = owner_id);

create policy "groups_own_all" on public.groups for all
  using (auth.uid() = created_by) with check (auth.uid() = created_by);

create policy "group_members_own_all" on public.group_members for all
  using (group_id in (select id from public.groups where created_by = auth.uid()) or auth.uid() = user_id)
  with check (group_id in (select id from public.groups where created_by = auth.uid()) or auth.uid() = user_id);

create policy "bills_own_all" on public.bills for all
  using (auth.uid() = created_by) with check (auth.uid() = created_by);

create policy "bill_items_own_all" on public.bill_items for all
  using (bill_id in (select id from public.bills where created_by = auth.uid()))
  with check (bill_id in (select id from public.bills where created_by = auth.uid()));

-- ============================================================================
-- Secure Scoped RPCs for Real-Time Shared Bill Collaboration (via share_code)
-- ============================================================================
create or replace function public.get_shared_bill(p_share_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill record;
  v_items jsonb;
begin
  if p_share_code is null or char_length(p_share_code) < 12 then
    return null;
  end if;

  select * into v_bill from public.bills where share_code = p_share_code limit 1;
  if not found then
    return null;
  end if;

  select coalesce(jsonb_agg(to_jsonb(bi) order by bi.sort_order), '[]'::jsonb)
  into v_items
  from public.bill_items bi
  where bi.bill_id = v_bill.id;

  return jsonb_build_object(
    'bill', to_jsonb(v_bill) - 'created_by',
    'items', v_items
  );
end;
$$;

create or replace function public.toggle_shared_item_person(
  p_share_code text,
  p_item_id uuid,
  p_person_name text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bill_id uuid;
  v_clean_name text;
  v_assigned jsonb;
  v_next jsonb;
begin
  v_clean_name := left(trim(regexp_replace(coalesce(p_person_name, ''), '[<>]', '', 'g')), 50);
  if v_clean_name = '' or p_share_code is null then
    raise exception 'Invalid input';
  end if;

  select id into v_bill_id from public.bills where share_code = p_share_code limit 1;
  if v_bill_id is null then
    raise exception 'Bill not found';
  end if;

  select assigned_to into v_assigned
  from public.bill_items
  where id = p_item_id and bill_id = v_bill_id;

  if v_assigned is null then
    raise exception 'Item not found';
  end if;

  if v_assigned ? v_clean_name then
    select coalesce(jsonb_agg(elem), '[]'::jsonb)
    into v_next
    from jsonb_array_elements_text(v_assigned) as elem
    where elem <> v_clean_name;
  else
    v_next := v_assigned || to_jsonb(v_clean_name);
  end if;

  update public.bill_items
  set assigned_to = v_next
  where id = p_item_id and bill_id = v_bill_id;

  -- Ensure participant name is also listed on the bill
  update public.bills
  set participants = case
      when participants ? v_clean_name then participants
      else participants || to_jsonb(v_clean_name)
    end,
    updated_at = now()
  where id = v_bill_id;

  return v_next;
end;
$$;

grant execute on function public.get_shared_bill(text) to anon, authenticated;
grant execute on function public.toggle_shared_item_person(text, uuid, text) to anon, authenticated;

-- Enable Supabase Realtime on bills & bill_items
alter publication supabase_realtime add table public.bills;
alter publication supabase_realtime add table public.bill_items;
