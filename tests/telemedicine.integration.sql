-- Run only on an isolated database containing tests/local-roles.sql and tests/telemedicine.sql.
begin;
do $$
declare
  doctor uuid := gen_random_uuid();
  administrator uuid := gen_random_uuid();
  patient uuid := gen_random_uuid();
  person uuid := gen_random_uuid();
  appointment uuid := gen_random_uuid();
  host uuid := gen_random_uuid();
  visitor uuid := gen_random_uuid();
  token uuid;
  waiting jsonb;
  admitted jsonb;
  result jsonb;
begin
  insert into auth.users(id) values (doctor),(administrator),(patient);
  update public.user_roles set role='doctor' where user_id=doctor;
  update public.user_roles set role='admin' where user_id=administrator;
  insert into public.patients(id,owner_id,name) values (person,doctor,'Pessoa de teste');
  insert into public.sessions(id,patient_id,owner_id,starts_at,ends_at,format)
    values (appointment,person,doctor,now(),now()+interval '50 minutes','online');
  perform set_config('request.jwt.claims',jsonb_build_object('sub',doctor)::text,true);
  set local role authenticated;
  result := public.video_room('open',appointment,host,person,null);
  token := (result->>'invitation')::uuid;
  assert token is not null and result->>'state'='empty';
  assert public.video_room('open',appointment,host,gen_random_uuid(),null)->>'state'='closed';
  assert public.video_summary(appointment,person,null,null)->>'body'='';
  assert public.video_summary(appointment,person,'Primeiro resumo',0)->>'revision'='1';
  assert public.video_summary(appointment,person,'Desatualizado',0)->>'conflict'='true';
  assert public.video_summary(appointment,person,'Resumo revisado',1)->>'revision'='2';
  assert public.video_summary(appointment,person,null,null)->>'body'='Resumo revisado';
  assert not has_table_privilege('authenticated','public.video_rooms','select');
  assert not has_table_privilege('anon','public.video_rooms','update');
  assert not has_table_privilege('authenticated','public.video_summaries','select');
  assert not has_function_privilege('anon','public.video_summary(uuid,uuid,text,integer)','execute');
  for result in select jsonb_build_object('sub',id) from unnest(array[administrator,patient]) as test(id) loop
    perform set_config('request.jwt.claims',result::text,true);
    begin
      perform public.video_summary(appointment,person,null,null);
      raise exception 'unauthorized summary read';
    exception when insufficient_privilege then null; end;
    begin
      perform public.video_room('open',appointment,host,person,null);
      raise exception 'unauthorized hosting';
    exception when insufficient_privilege then null; end;
  end loop;
  reset role;
  set local role anon;
  perform set_config('request.jwt.claims','{}',true);
  assert public.video_room('join',gen_random_uuid(),visitor,null,null)->>'state'='closed';
  waiting := public.video_room('join',token,visitor,null,null);
  assert waiting->>'state'='waiting' and waiting->>'channel' is null;
  assert not (waiting ? 'invitation' or waiting ? 'patient_id' or waiting ? 'doctor_id');
  assert public.video_room('join',token,gen_random_uuid(),null,null)->>'state'='busy';
  assert public.video_room('wait',token,gen_random_uuid(),null,null)->>'state'='closed';
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',doctor)::text,true);
  assert public.video_room('admit',appointment,host,person,gen_random_uuid())->>'channel' is null;
  admitted := public.video_room('admit',appointment,host,person,(waiting->>'request')::uuid);
  assert admitted->>'state'='admitted';
  assert public.video_room('wait',token,visitor,null,null)->>'channel'=admitted->>'channel';
  assert public.video_room('open',appointment,gen_random_uuid(),person,null)->>'state'='busy';
  result := public.video_room('rotate',appointment,host,person,null);
  assert result->>'state'='empty' and result->>'invitation'<>token::text;
  assert public.video_room('wait',token,visitor,null,null)->>'state'='closed';
  token := (result->>'invitation')::uuid;
  update public.sessions set status='canceled' where id=appointment;
  assert public.video_room('join',token,visitor,null,null)->>'state'='closed';
  update public.sessions set status='scheduled', starts_at=now()+interval '1 day',ends_at=now()+interval '1 day 50 minutes' where id=appointment;
  result := public.video_room('open',appointment,host,person,null);
  assert public.video_room('join',(result->>'invitation')::uuid,visitor,null,null)->>'state'='early';
  assert public.video_room('close',appointment,host,person,null)->>'state'='closed';
  assert public.video_room('join',(result->>'invitation')::uuid,visitor,null,null)->>'state'='closed';
end $$;
rollback;
