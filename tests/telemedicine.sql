-- Schema reference for the Lovable Cloud migration. In local tests apply after local-roles.sql.
-- Neither table is accessible via the REST table API, even by the administrative UI.
create table public.video_rooms (
  session_id uuid primary key references public.sessions(id) on delete cascade,
  doctor_id uuid not null references auth.users(id) on delete cascade,
  invitation uuid not null unique default gen_random_uuid(),
  host_key uuid not null,
  guest_key uuid,
  request_id uuid,
  channel_id uuid,
  last_guest timestamptz,
  last_host timestamptz not null default now()
);
alter table public.video_rooms enable row level security;
revoke all on public.video_rooms from public, anon, authenticated;

create table public.video_summaries (
  session_id uuid primary key references public.sessions(id) on delete restrict,
  patient_id uuid not null references public.patients(id) on delete restrict,
  doctor_id uuid not null references auth.users(id) on delete restrict,
  body text not null check (length(btrim(body)) between 1 and 16000),
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.video_summaries enable row level security;
revoke all on public.video_summaries from public, anon, authenticated;

-- Never carry an old invitation into a different appointment or patient.
create function public.invalidate_video_room() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.video_rooms where session_id = old.id;
  return new;
end $$;
revoke all on function public.invalidate_video_room() from public, anon, authenticated;
create trigger invalidate_video_room after update of patient_id, starts_at, ends_at, format, status
on public.sessions for each row
when ((old.patient_id,old.starts_at,old.ends_at,old.format,old.status)
  is distinct from (new.patient_id,new.starts_at,new.ends_at,new.format,new.status))
execute function public.invalidate_video_room();

-- p_key is the appointment ID for the doctor, the opaque invitation for a guest.
-- p_peer is a fresh per-tab secret, never returned to the other participant.
create function public.video_room(p_action text, p_key uuid, p_peer uuid, p_patient uuid, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.video_rooms;
  s public.sessions;
  guest boolean := p_action in ('join','wait','leave');
  closed constant jsonb := '{"state":"closed"}'::jsonb;
  result jsonb;
begin
  if p_action is null or p_key is null or p_peer is null then return closed; end if;
  if guest then
    select a.* into s from public.sessions a join public.video_rooms v on v.session_id = a.id
    where v.invitation = p_key for share of a;
  else
    if auth.uid() is null or not public.has_role(auth.uid(), 'doctor') then
      raise exception 'doctor_only' using errcode = '42501';
    end if;
    select * into s from public.sessions where id = p_key and patient_id = p_patient for share;
  end if;
  if s.id is null or s.status <> 'scheduled' or s.format <> 'online' or now() >= s.ends_at + interval '60 minutes' then
    return closed;
  end if;
  if p_action = 'open' then
    insert into public.video_rooms(session_id,doctor_id,host_key) values(s.id,auth.uid(),p_peer)
    on conflict(session_id) do nothing;
  end if;
  select * into r from public.video_rooms where session_id = s.id for update;
  if r.session_id is null or not public.has_role(r.doctor_id, 'doctor') then return closed; end if;
  if guest then
    if r.invitation <> p_key then return closed; end if;
    if now() < s.starts_at - interval '30 minutes' then return '{"state":"early"}'::jsonb; end if;
    if p_action = 'join' then
      if r.guest_key is distinct from p_peer then
        if r.last_guest > now() - interval '45 seconds' then return '{"state":"busy"}'::jsonb; end if;
        r.guest_key := p_peer;
        r.request_id := gen_random_uuid();
        r.channel_id := null;
      end if;
    elsif r.guest_key is distinct from p_peer then return closed;
    end if;
    if p_action = 'leave' then
      update public.video_rooms set guest_key=null, request_id=null, channel_id=null, last_guest=null
      where session_id=s.id;
      return closed;
    end if;
    if r.channel_id is not null and r.last_host < now() - interval '45 seconds' then return closed; end if;
    update public.video_rooms set guest_key=r.guest_key, request_id=r.request_id, channel_id=r.channel_id, last_guest=now()
    where session_id=s.id;
  else
    if r.doctor_id <> auth.uid() then return closed; end if;
    if p_action = 'open' and r.host_key <> p_peer then
      if r.channel_id is not null and r.last_host > now() - interval '45 seconds' then
        return '{"state":"busy"}'::jsonb;
      end if;
      r.host_key := p_peer;
      r.channel_id := null;
    end if;
    if r.host_key <> p_peer then return closed; end if;
    if p_action = 'close' then
      delete from public.video_rooms where session_id=s.id;
      return closed;
    end if;
    if p_action = 'rotate' or r.last_guest < now() - interval '45 seconds' then
      if p_action = 'rotate' then r.invitation := gen_random_uuid(); end if;
      r.guest_key := null;
      r.request_id := null;
      r.channel_id := null;
      r.last_guest := null;
    end if;
    if p_action = 'admit' and r.request_id is not null and r.request_id = p_request
      and r.channel_id is null and now() >= s.starts_at - interval '30 minutes' then
      r.channel_id := gen_random_uuid();
    end if;
    update public.video_rooms set host_key=r.host_key, invitation=r.invitation, guest_key=r.guest_key,
      request_id=r.request_id, channel_id=r.channel_id, last_guest=r.last_guest, last_host=now()
    where session_id=s.id;
  end if;
  result := jsonb_build_object('state',case when r.channel_id is not null then 'admitted'
    when r.request_id is not null then 'waiting' else 'empty' end,
    'request', r.request_id, 'channel', r.channel_id);
  if not guest then result := result || jsonb_build_object('invitation',r.invitation); end if;
  return result;
end $$;
revoke all on function public.video_room(text,uuid,uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.video_room(text,uuid,uuid,uuid,uuid) to anon, authenticated;

-- Only the treating doctor's own reviewed text can be read or updated.
create function public.video_summary(p_session uuid,p_patient uuid,p_body text,p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  entry public.video_summaries;
begin
  if auth.uid() is null or not public.has_role(auth.uid(),'doctor') then
    raise exception 'doctor_only' using errcode = '42501';
  end if;
  perform 1 from public.sessions where id=p_session and patient_id=p_patient and format='online'
    and status <> 'canceled' for share;
  if not found then raise exception 'unavailable' using errcode = '42501'; end if;
  if p_body is null then
    select * into entry from public.video_summaries where session_id=p_session and patient_id=p_patient and doctor_id=auth.uid();
  elsif p_revision=0 then
    insert into public.video_summaries(session_id,patient_id,doctor_id,body) values(p_session,p_patient,auth.uid(),p_body)
      on conflict do nothing returning * into entry;
  else
    update public.video_summaries set body=p_body,revision=revision+1,updated_at=now()
    where session_id=p_session and patient_id=p_patient and doctor_id=auth.uid() and revision=p_revision
    returning * into entry;
  end if;
  if entry.session_id is null and p_body is not null then return '{"conflict":true}'::jsonb; end if;
  return jsonb_build_object('body',coalesce(entry.body,''),'revision',coalesce(entry.revision,0),'updated_at',entry.updated_at);
end $$;
revoke all on function public.video_summary(uuid,uuid,text,integer) from public, anon, authenticated;
grant execute on function public.video_summary(uuid,uuid,text,integer) to authenticated;
