-- Standalone administrative video checks. No patient, appointment, notes or media.
-- Only the definer function may access the one transient slot per administrator.
create table public.video_test_rooms (
  admin_id uuid primary key references auth.users(id) on delete cascade,
  host_key uuid not null,
  invitation uuid not null unique default gen_random_uuid(),
  guest_key uuid,
  request_id uuid,
  channel_id uuid,
  last_host timestamptz not null default now(),
  last_guest timestamptz
);
alter table public.video_test_rooms enable row level security;
revoke all on public.video_test_rooms from public, anon, authenticated;

create function public.video_test_room(p_action text, p_peer uuid, p_invitation uuid, p_request uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.video_test_rooms;
  guest boolean := p_action in ('join','wait','leave');
  closed constant jsonb := '{"state":"closed"}'::jsonb;
  busy constant jsonb := '{"state":"busy"}'::jsonb;
  cutoff timestamptz := now() - interval '90 seconds';
  result jsonb;
begin
  if p_action is null or p_peer is null then return closed; end if;
  if guest then
    select * into r from public.video_test_rooms where invitation = p_invitation for update;
    if not found or r.last_host < cutoff or not public.has_role(r.admin_id, 'admin') then return closed; end if;
    if p_action = 'join' and r.guest_key is distinct from p_peer then
      if r.last_guest >= cutoff or r.channel_id is not null then return busy; end if;
      r.guest_key := p_peer;
      r.request_id := gen_random_uuid();
    elsif r.guest_key is distinct from p_peer or r.last_guest < cutoff then
      return closed;
    end if;
    if p_action = 'leave' then
      if r.channel_id is not null then
        delete from public.video_test_rooms where admin_id = r.admin_id;
      else
        update public.video_test_rooms set guest_key = null, request_id = null, last_guest = null
          where admin_id = r.admin_id;
      end if;
      return closed;
    end if;
    update public.video_test_rooms set guest_key = r.guest_key, request_id = r.request_id, last_guest = now()
      where admin_id = r.admin_id;
  else
    if p_action not in ('open','watch','admit','rotate','close') or p_invitation is not null then return closed; end if;
    if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
      raise exception 'admin_only' using errcode = '42501';
    end if;
    if p_action = 'open' then
      insert into public.video_test_rooms (admin_id, host_key) values (auth.uid(), p_peer)
        on conflict (admin_id) do nothing;
    end if;
    select * into r from public.video_test_rooms where admin_id = auth.uid() for update;
    if not found then return closed; end if;
    if p_action = 'open' and (r.host_key <> p_peer or r.last_host < cutoff) then
      if r.channel_id is not null and r.last_host >= cutoff then return busy; end if;
      r.host_key := p_peer;
      p_action := 'rotate';
    elsif r.host_key <> p_peer or r.last_host < cutoff then
      return closed;
    end if;
    if p_action = 'close' or (r.channel_id is not null and r.last_guest < cutoff) then
      delete from public.video_test_rooms where admin_id = r.admin_id;
      return closed;
    end if;
    if p_action = 'rotate' or r.last_guest < cutoff then
      r.invitation := gen_random_uuid();
      r.guest_key := null;
      r.request_id := null;
      r.last_guest := null;
      r.channel_id := null;
    end if;
    if p_action = 'admit' and r.request_id = p_request and r.channel_id is null then
      r.channel_id := gen_random_uuid();
    end if;
    update public.video_test_rooms set host_key = r.host_key, invitation = r.invitation,
      guest_key = r.guest_key, request_id = r.request_id, channel_id = r.channel_id,
      last_host = now(), last_guest = r.last_guest where admin_id = r.admin_id;
  end if;
  result := jsonb_build_object('state',case when r.channel_id is not null then 'admitted'
    when r.request_id is not null then 'waiting' else 'empty' end,
    'request', r.request_id, 'channel', r.channel_id);
  if not guest then result := result || jsonb_build_object('invitation',r.invitation); end if;
  return result;
end $$;
revoke all on function public.video_test_room(text,uuid,uuid,uuid) from public, anon, authenticated;
grant execute on function public.video_test_room(text,uuid,uuid,uuid) to anon, authenticated;
