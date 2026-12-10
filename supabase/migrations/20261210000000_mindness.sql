begin;

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;
set local search_path = public, extensions;

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  email text check (char_length(email) <= 254),
  phone text check (char_length(phone) <= 32),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (owner_id, id)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  patient_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  format text not null check (format in ('in_person', 'online')),
  status text not null default 'scheduled' check (status in ('scheduled', 'completed', 'canceled')),
  created_at timestamptz not null default now(),
  foreign key (owner_id, patient_id) references public.patients(owner_id, id),
  check (ends_at - starts_at between interval '15 minutes' and interval '180 minutes'),
  constraint sessions_no_overlap exclude using gist (
    owner_id with =,
    tstzrange(starts_at, ends_at, '[)') with &&
  ) where (status <> 'canceled')
);

create index patients_owner_name_id on public.patients (owner_id, name, id);
create index sessions_owner_start_id on public.sessions (owner_id, starts_at, id);
create index sessions_owner_patient on public.sessions (owner_id, patient_id);

alter table public.patients enable row level security;
alter table public.sessions enable row level security;

revoke all on public.patients, public.sessions from public, anon, authenticated;
grant select on public.patients, public.sessions to authenticated;
grant insert (name, email, phone, active), update (name, email, phone, active) on public.patients to authenticated;
grant insert (patient_id, starts_at, ends_at, format, status),
      update (patient_id, starts_at, ends_at, format, status) on public.sessions to authenticated;

create policy "Professional manages own patients"
  on public.patients for all to authenticated
  using (
    (select auth.uid()) = owner_id
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  )
  with check (
    (select auth.uid()) = owner_id
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  );

create policy "Professional manages own sessions"
  on public.sessions for all to authenticated
  using (
    (select auth.uid()) = owner_id
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  )
  with check (
    (select auth.uid()) = owner_id
    and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true'
  );

commit;
