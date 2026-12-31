-- The profile link is created deliberately by staff. No email-only access to appointments.
create table public.patient_accounts (
  patient_id uuid primary key references public.patients(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade
);
create table public.session_notes (
  session_id uuid primary key references public.sessions(id) on delete restrict,
  patient_id uuid not null references public.patients(id) on delete restrict,
  document jsonb not null check (jsonb_typeof(document) = 'object' and document->>'type' = 'doc'
    and octet_length(document::text) <= 2000000),
  revision integer not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.patient_accounts enable row level security;
alter table public.session_notes enable row level security;
revoke all on public.patient_accounts, public.session_notes from public, anon, authenticated;

create function public.practice_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.user_roles where user_id=auth.uid() and role in ('doctor','admin')
  )
$$;
revoke all on function public.practice_staff() from public, anon, authenticated;

create function public.linked_patient() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.id from public.patient_accounts a join public.patients p on p.id=a.patient_id
  join auth.users u on u.id=a.user_id
  where u.id=auth.uid() and public.has_role(u.id,'patient') and p.active
    and u.deleted_at is null and (u.banned_until is null or u.banned_until <= now())
    and u.email_confirmed_at is not null and lower(trim(u.email))=lower(trim(p.email))
$$;
revoke all on function public.linked_patient() from public, anon, authenticated;

create function public.patient_access(p_patient uuid, p_action text, p_email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  p public.patients;
  account uuid;
  address text;
begin
  if not public.practice_staff() then raise exception 'staff_only' using errcode='42501'; end if;
  select * into strict p from public.patients where id=p_patient for update;
  address := nullif(lower(trim(p.email)), '');
  if p_action = 'unlink' then
    delete from public.patient_accounts where patient_id=p.id;
    return '{"state":"unlinked"}'::jsonb;
  end if;
  if address is null or not p.active or address is distinct from lower(trim(p_email)) then
    return '{"state":"unavailable"}'::jsonb;
  end if;
  if (select count(*) from public.patients where active and lower(trim(email))=address) <> 1 then
    return '{"state":"duplicate"}'::jsonb;
  end if;
  begin
    select id into strict account from auth.users u where lower(trim(u.email))=address
      and u.deleted_at is null and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until <= now()) and public.has_role(u.id,'patient');
  exception when no_data_found or too_many_rows then
    return '{"state":"missing"}'::jsonb;
  end;
  if p_action='link' then
    insert into public.patient_accounts(patient_id,user_id) values(p.id,account) on conflict do nothing;
  end if;
  if exists (select 1 from public.patient_accounts where patient_id=p.id and user_id=account) then
    return '{"state":"linked"}'::jsonb;
  end if;
  if exists (select 1 from public.patient_accounts where patient_id=p.id or user_id=account) then
    return '{"state":"duplicate"}'::jsonb;
  end if;
  return '{"state":"unlinked"}'::jsonb;
end $$;
revoke all on function public.patient_access(uuid,text,text) from public,anon,authenticated;
grant execute on function public.patient_access(uuid,text,text) to authenticated;

create function public.clear_patient_access() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.patient_accounts where patient_id=old.id;
  return new;
end $$;
revoke all on function public.clear_patient_access() from public,anon,authenticated;
create trigger clear_patient_access after update of email,active on public.patients
  for each row when (old.email is distinct from new.email or not new.active)
  execute function public.clear_patient_access();

create function public.my_sessions() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  patient uuid;
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'patient') then
    raise exception 'patient_only' using errcode='42501';
  end if;
  patient := public.linked_patient();
  return jsonb_build_object('linked',patient is not null,'sessions',coalesce((
    select jsonb_agg(jsonb_build_object('id',s.id,'starts_at',s.starts_at,'ends_at',s.ends_at,
      'format',s.format,'status',s.status) order by s.starts_at)
    from public.sessions s where s.patient_id=patient and s.status='scheduled'
    and s.ends_at + interval '60 minutes' > now()
  ),'[]'::jsonb));
end $$;
revoke all on function public.my_sessions() from public,anon,authenticated;
grant execute on function public.my_sessions() to authenticated;

-- One shared document per appointment, with optimistic locking.
create function public.session_document(p_session uuid,p_patient uuid,p_document jsonb,p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  entry public.session_notes;
begin
  if not public.practice_staff() then raise exception 'staff_only' using errcode='42501'; end if;
  perform 1 from public.sessions where id=p_session and patient_id=p_patient for share;
  if not found then raise exception 'unavailable' using errcode='42501'; end if;
  if p_document is null then
    select * into entry from public.session_notes where session_id=p_session and patient_id=p_patient;
  elsif p_revision=0 then
    insert into public.session_notes(session_id,patient_id,document,updated_by)
    values(p_session,p_patient,p_document,auth.uid()) on conflict do nothing returning * into entry;
  else
    update public.session_notes set document=p_document,revision=revision+1,updated_at=now(),updated_by=auth.uid()
      where session_id=p_session and patient_id=p_patient and revision=p_revision returning * into entry;
  end if;
  if p_document is not null and entry.session_id is null then
    select * into entry from public.session_notes where session_id=p_session and patient_id=p_patient;
    if entry.document is distinct from p_document then return '{"conflict":true}'::jsonb; end if;
  end if;
  return jsonb_build_object('document',case when p_document is null then entry.document end,
    'revision',coalesce(entry.revision,0),'updated_at',entry.updated_at);
end $$;
revoke all on function public.session_document(uuid,uuid,jsonb,integer) from public,anon,authenticated;
grant execute on function public.session_document(uuid,uuid,jsonb,integer) to authenticated;

create function public.keep_session_patient() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.session_notes where session_id=old.id)
    or exists(select 1 from public.video_summaries where session_id=old.id) then
    raise exception 'session_has_notes' using errcode='23514';
  end if;
  return new;
end $$;
revoke all on function public.keep_session_patient() from public,anon,authenticated;
create trigger keep_session_patient before update of patient_id on public.sessions
  for each row when (old.patient_id is distinct from new.patient_id)
  execute function public.keep_session_patient();

-- Share an opaque invitation without taking over an active call.
-- A signed-in patient can also request admission by their own appointment ID.
create or replace function public.video_room(p_action text, p_key uuid, p_peer uuid, p_patient uuid, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.video_rooms;
  s public.sessions;
  portal boolean := p_action in ('profile_join','profile_wait','profile_leave');
  guest boolean := portal or p_action in ('join','wait','leave');
  closed constant jsonb := '{"state":"closed"}'::jsonb;
  result jsonb;
begin
  if p_action is null or p_key is null or p_peer is null then return closed; end if;
  if portal then
    select * into s from public.sessions where id=p_key and patient_id=public.linked_patient() for share;
    p_action := substr(p_action,9);
  elsif guest then
    select a.* into s from public.sessions a join public.video_rooms v on v.session_id = a.id
    where v.invitation = p_key for share of a;
  else
    if not public.practice_staff() then raise exception 'staff_only' using errcode='42501'; end if;
    if p_action not in ('open','share','watch','rotate','admit','close') then return closed; end if;
    select * into s from public.sessions where id=p_key and patient_id=p_patient for share;
  end if;
  if s.id is null or s.status <> 'scheduled' or s.format <> 'online' or now() >= s.ends_at + interval '60 minutes' then
    return closed;
  end if;
  if p_action in ('open','share') then
    insert into public.video_rooms(session_id,doctor_id,host_key,last_host)
      values(s.id,auth.uid(),p_peer,case when p_action='share' then '-infinity'::timestamptz else now() end)
      on conflict(session_id) do nothing;
  end if;
  select * into r from public.video_rooms where session_id = s.id for update;
  if portal and p_action='join' and r.session_id is null then
    return '{"state":"preparing"}'::jsonb;
  end if;
  if r.session_id is null then return closed; end if;
  if p_action='share' then
    return jsonb_build_object('state','empty','invitation',r.invitation);
  end if;
  if guest then
    if not portal and r.invitation <> p_key then return closed; end if;
    if not exists(select 1 from public.user_roles where user_id=r.doctor_id and role in ('doctor','admin')) then
      return closed;
    end if;
    if now() < s.starts_at - interval '30 minutes' then return '{"state":"early"}'::jsonb; end if;
    if p_action='join' then
      if r.guest_key is distinct from p_peer then
        if r.last_guest > now() - interval '45 seconds' then return '{"state":"busy"}'::jsonb; end if;
        r.guest_key := p_peer;
        r.request_id := gen_random_uuid();
        r.channel_id := null;
      end if;
    elsif r.guest_key is distinct from p_peer then return closed;
    end if;
    if p_action='leave' then
      update public.video_rooms set guest_key=null, request_id=null, channel_id=null, last_guest=null
      where session_id=s.id;
      return closed;
    end if;
    if r.channel_id is not null and r.last_host < now() - interval '45 seconds' then return closed; end if;
    update public.video_rooms set guest_key=r.guest_key, request_id=r.request_id, channel_id=r.channel_id, last_guest=now()
    where session_id=s.id;
  else
    if p_action='open' and (r.host_key <> p_peer or r.doctor_id <> auth.uid()) then
      if r.channel_id is not null and r.last_host > now() - interval '45 seconds' then
        return '{"state":"busy"}'::jsonb;
      end if;
      r.doctor_id := auth.uid();
      r.host_key := p_peer;
      r.channel_id := null;
    end if;
    if r.host_key <> p_peer or r.doctor_id <> auth.uid() then return closed; end if;
    if p_action='close' then
      delete from public.video_rooms where session_id=s.id;
      return closed;
    end if;
    if p_action='rotate' or r.last_guest < now() - interval '45 seconds' then
      if p_action='rotate' then r.invitation:=gen_random_uuid(); end if;
      r.guest_key:=null;
      r.request_id:=null;
      r.channel_id:=null;
      r.last_guest:=null;
    end if;
    if p_action='admit' and r.request_id is not null and r.request_id = p_request
      and r.channel_id is null and now() >= s.starts_at - interval '30 minutes' then
      r.channel_id:=gen_random_uuid();
    end if;
    update public.video_rooms set doctor_id=r.doctor_id, host_key=r.host_key, invitation=r.invitation, guest_key=r.guest_key,
      request_id=r.request_id, channel_id=r.channel_id, last_guest=r.last_guest, last_host=now()
      where session_id=s.id;
  end if;
  result := jsonb_build_object('state',case when r.channel_id is not null then 'admitted'
    when r.request_id is not null then 'waiting' else 'empty' end,
    'request',r.request_id,'channel',r.channel_id,'administrator',public.has_role(r.doctor_id,'admin'));
  if not guest then result:=result || jsonb_build_object('invitation',r.invitation); end if;
  return result;
end $$;
revoke all on function public.video_room(text,uuid,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.video_room(text,uuid,uuid,uuid,uuid) to anon,authenticated;
