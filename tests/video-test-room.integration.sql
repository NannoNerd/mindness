-- Run against an empty local fixture, never against production.
begin;
do $$
declare
  administrator uuid := gen_random_uuid();
  doctor uuid := gen_random_uuid();
  patient uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  guest uuid := gen_random_uuid();
  invite uuid;
  info jsonb;
  waiting jsonb;
  admitted jsonb;
  other uuid;
begin
  insert into auth.users(id) values (administrator),(doctor),(patient);
  update public.user_roles set role='admin' where user_id=administrator;
  update public.user_roles set role='doctor' where user_id=doctor;
  assert not has_table_privilege('authenticated','public.video_test_rooms','select,insert,update,delete');
  assert not has_table_privilege('anon','public.video_test_rooms','select,insert,update,delete');

  set local role authenticated;
  foreach other in array array[doctor,patient] loop
    perform set_config('request.jwt.claims',jsonb_build_object('sub',other)::text,true);
    begin
      perform public.video_test_room('open',peer,null,null);
      raise exception 'Invalid host';
    exception when insufficient_privilege then null; end;
  end loop;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',administrator)::text,true);
  info := public.video_test_room('open',peer,null,null);
  invite := (info->>'invitation')::uuid;
  assert invite is not null and info->>'state'='empty';
  assert public.video_test_room('open',peer,null,null)->>'invitation'=invite::text;
  assert public.video_test_room('watch',gen_random_uuid(),null,null)->>'state'='closed';
  assert public.video_room('join',invite,guest,null,null)->>'state'='closed';
  begin
    perform public.video_room('open',gen_random_uuid(),peer,gen_random_uuid(),null);
    raise exception 'Admin opened a clinical room';
  exception when insufficient_privilege then null; end;
  begin
    perform public.video_summary(gen_random_uuid(),gen_random_uuid(),null,null);
    raise exception 'Admin accessed a clinical summary';
  exception when insufficient_privilege then null; end;

  reset role;
  set local role anon;
  perform set_config('request.jwt.claims','{}',true);
  begin
    perform public.video_test_room('open',guest,null,null);
    raise exception 'Anonymous host';
  exception when insufficient_privilege then null; end;
  assert public.video_test_room('join',guest,gen_random_uuid(),null)->>'state'='closed';
  waiting := public.video_test_room('join',guest,invite,null);
  assert waiting->>'state'='waiting' and waiting->>'channel' is null;
  assert not (waiting ?| array['admin_id','host_key','invitation','guest_key','patient_id']);
  assert public.video_test_room('join',gen_random_uuid(),invite,null)->>'state'='busy';
  assert public.video_test_room('wait',gen_random_uuid(),invite,null)->>'state'='closed';
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',administrator)::text,true);
  assert public.video_test_room('admit',peer,null,gen_random_uuid())->>'channel' is null;
  admitted := public.video_test_room('admit',peer,null,(waiting->>'request')::uuid);
  assert admitted->>'state'='admitted' and admitted->>'channel' is not null;
  assert public.video_test_room('open',gen_random_uuid(),null,null)->>'state'='busy';
  assert public.video_test_room('wait',guest,invite,null)->>'channel'=admitted->>'channel';
  assert public.video_test_room('wait',gen_random_uuid(),invite,null)->>'channel' is null;
  info := public.video_test_room('rotate',peer,null,null);
  assert info->>'state'='empty' and info->>'invitation'<>invite::text;
  assert public.video_test_room('wait',guest,invite,null)->>'state'='closed';
  invite := (info->>'invitation')::uuid;
  assert public.video_test_room('join',guest,invite,null)->>'state'='waiting';
  assert public.video_test_room('leave',guest,invite,null)->>'state'='closed';
  assert public.video_test_room('watch',peer,null,null)->>'state'='empty';
  reset role;
  update public.video_test_rooms set last_host=now()-interval '2 minutes';
  assert public.video_test_room('join',guest,invite,null)->>'state'='closed';
  info := public.video_test_room('open',peer,null,null);
  assert info->>'invitation'<>invite::text;
  invite := (info->>'invitation')::uuid;
  update public.user_roles set role='patient' where user_id=administrator;
  assert public.video_test_room('join',guest,invite,null)->>'state'='closed';
  update public.user_roles set role='admin' where user_id=administrator;
  assert public.video_test_room('close',peer,null,null)->>'state'='closed';
  assert public.video_test_room('join',guest,invite,null)->>'state'='closed';
  assert not exists (select from public.video_test_rooms);
  assert not exists (select from public.patients);
  assert not exists (select from public.sessions);
  assert not exists (select from public.video_rooms);
  assert not exists (select from public.video_summaries);
end $$;
rollback;
