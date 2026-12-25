-- Local development fixture for an empty Supabase instance, before creating users.
-- The hosted database already has its roles and policies. No users are provisioned here.
begin;
do $$
begin
  if exists (select 1 from auth.users) or exists (select 1 from public.patients) then
    raise exception 'This fixture requires a new, empty local database.';
  end if;
end $$;

create type public.app_role as enum ('admin', 'doctor', 'patient');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now()
);

comment on table public.user_roles is 'One role per account; singleton doctor and admin; new accounts default to patient.';

create unique index user_roles_single_admin on public.user_roles (role) where role = 'admin';
create unique index user_roles_single_doctor on public.user_roles (role) where role = 'doctor';

grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;

alter table public.user_roles enable row level security;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = _user_id
      and role = _role
  )
$$;

do $$
begin
  if exists (select 1 from pg_policies where roles && array['public', 'anon']::name[] and concat(qual, ' ', with_check) ~ '(^|[^A-Za-z0-9_.]|public\.)has_role\(') then
    raise exception 'a policy that calls has_role still applies to anon: add to authenticated before this revoke';
  end if;
end $$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

create policy "Users read own role"
  on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()));

create policy "Admin reads all roles"
  on public.user_roles for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.assign_patient_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_roles (user_id, role)
  values (new.id, 'patient')
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke execute on function public.assign_patient_role() from public, anon, authenticated;

create trigger assign_patient_role_after_signup
  after insert on auth.users
  for each row execute function public.assign_patient_role();

drop policy if exists "Professional manages own patients" on public.patients;
drop policy if exists "Professional manages own sessions" on public.sessions;

create policy "Doctor and admin read patients"
  on public.patients for select to authenticated
  using (
    (select public.has_role((select auth.uid()), 'doctor'))
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create policy "Doctor and admin create patients"
  on public.patients for insert to authenticated
  with check (
    (select public.has_role((select auth.uid()), 'doctor'))
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create policy "Doctor and admin update patients"
  on public.patients for update to authenticated
  using (
    (select public.has_role((select auth.uid()), 'doctor'))
    or (select public.has_role((select auth.uid()), 'admin'))
  )
  with check (
    (select public.has_role((select auth.uid()), 'doctor'))
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create policy "Admin deletes patients"
  on public.patients for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

create policy "Doctor and admin read sessions"
  on public.sessions for select to authenticated
  using (
    (select public.has_role((select auth.uid()), 'doctor'))
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create policy "Doctor and admin create sessions"
  on public.sessions for insert to authenticated
  with check (
    (select public.has_role((select auth.uid()), 'doctor'))
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create policy "Doctor and admin update sessions"
  on public.sessions for update to authenticated
  using (
    (select public.has_role((select auth.uid()), 'doctor'))
    or (select public.has_role((select auth.uid()), 'admin'))
  )
  with check (
    (select public.has_role((select auth.uid()), 'doctor'))
    or (select public.has_role((select auth.uid()), 'admin'))
  );

create policy "Admin deletes sessions"
  on public.sessions for delete to authenticated
  using ((select public.has_role((select auth.uid()), 'admin')));

grant delete on public.patients, public.sessions to authenticated;

commit;
