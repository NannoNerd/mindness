-- Apply on a local empty fixture after the corresponding schema.
begin;
do $$
declare
  dr uuid:=gen_random_uuid(); adm uuid:=gen_random_uuid(); client uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
  person uuid:=gen_random_uuid(); person2 uuid:=gen_random_uuid();
  meeting uuid:=gen_random_uuid(); meeting2 uuid:=gen_random_uuid();
  host uuid:=gen_random_uuid(); guest uuid:=gen_random_uuid(); link uuid;
  waiting jsonb; info jsonb; doc jsonb:='{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"Privado"}]}]}';
  email1 text:='ana@example.test';
begin
  insert into auth.users(id) values (dr),(adm),(other);
  insert into auth.users(id,email) values(client,email1);
  update public.user_roles set role='doctor' where user_id=dr;
  update public.user_roles set role='admin' where user_id=adm;
  insert into public.patients(id,owner_id,name,email) values(person,dr,'A',email1),(person2,dr,'B',null);
  insert into public.sessions(id,patient_id,owner_id,starts_at,ends_at,format)
    values(meeting,person,dr,now(),now()+interval '50 min','online'),
          (meeting2,person2,dr,now()+interval '3 hours',now()+interval '4 hours','online');
  assert not has_table_privilege('authenticated','public.session_notes','select,insert,update,delete');
  assert not has_table_privilege('anon','public.session_notes','select,insert,update,delete');
  assert not has_table_privilege('authenticated','public.patient_accounts','select,insert,update,delete');
  assert not has_function_privilege('anon','public.session_document(uuid,uuid,jsonb,integer)','execute');
  assert not has_function_privilege('anon','public.my_sessions()','execute');
  set local role authenticated;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',adm)::text,true);
  assert public.patient_access(person,'link',email1)->>'state'='missing';
  reset role;
  update auth.users set email_confirmed_at=now() where id=client;
  set local role authenticated;
  assert public.patient_access(person,'link','outro@example.test')->>'state'='unavailable';
  assert public.patient_access(person,'link',email1)->>'state'='linked';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',dr)::text,true);
  assert public.session_document(meeting,person,doc,0)->>'revision'='1';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',adm)::text,true);
  assert public.session_document(meeting,person,null,null)->'document'=doc;
  assert public.session_document(meeting,person,'{"type":"doc"}',0)->>'conflict'='true';
  assert public.session_document(meeting,person,doc,1)->>'revision'='2';
  begin
    perform public.session_document(meeting,person2,null,null);
    raise exception 'Notes returned under wrong patient';
  exception when insufficient_privilege then null; end;
  begin
    update public.sessions set patient_id=person2 where id=meeting;
    raise exception 'Swapped patient after saving notes';
  exception when check_violation then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other)::text,true);
  assert public.my_sessions()->'sessions'='[]'::jsonb;
  assert public.video_room('profile_join',meeting,guest,null,null)->>'state'='closed';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',client)::text,true);
  info:=public.my_sessions();
  assert jsonb_array_length(info->'sessions')=1 and info->'sessions'->0->>'id'=meeting::text;
  assert not ((info->'sessions'->0) ?| array['patient_id','document','invitation','notes','owner_id']);
  assert public.video_room('profile_join',meeting2,guest,null,null)->>'state'='closed';
  assert public.video_room('profile_join',meeting,guest,null,null)->>'state'='preparing';
  begin
    perform public.session_document(meeting,person,null,null);
    raise exception 'Client viewed document';
  exception when insufficient_privilege then null; end;
  begin
    perform public.session_document(meeting,person,doc,2);
    raise exception 'Client wrote document';
  exception when insufficient_privilege then null; end;
  begin
    perform public.patient_access(person,'unlink',email1);
    raise exception 'Client edited account link';
  exception when insufficient_privilege then null; end;
  begin
    perform public.video_room('share',meeting,guest,person,null);
    raise exception 'Client obtained share link';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',dr)::text,true);
  link:=(public.video_room('share',meeting,gen_random_uuid(),person,null)->>'invitation')::uuid;
  assert link is not null;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',client)::text,true);
  waiting:=public.video_room('profile_join',meeting,guest,null,null);
  assert waiting->>'state'='waiting' and waiting->>'channel' is null and not waiting?'invitation';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',adm)::text,true);
  assert public.video_room('open',meeting,host,person,null)->>'invitation'=link::text;
  info:=public.video_room('admit',meeting,host,person,(waiting->>'request')::uuid);
  assert info->>'state'='admitted' and info->>'administrator'='true';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',client)::text,true);
  assert public.video_room('profile_wait',meeting,guest,null,null)->>'channel'=info->>'channel';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',dr)::text,true);
  assert public.video_room('open',meeting,gen_random_uuid(),person,null)->>'state'='busy';
  assert public.video_room('share',meeting,gen_random_uuid(),person,null)->>'channel' is null;
  assert public.patient_access(person,'unlink',email1)->>'state'='unlinked';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',client)::text,true);
  assert public.video_room('profile_wait',meeting,guest,null,null)->>'state'='closed';
  assert public.my_sessions()->>'linked'='false';
  perform set_config('request.jwt.claims',jsonb_build_object('sub',adm)::text,true);
  assert public.video_room('close',meeting,host,person,null)->>'state'='closed';
  assert public.patient_access(person,'link',email1)->>'state'='linked';
  update public.patients set email='changed@example.test' where id=person;
  reset role;
  assert not exists(select from public.patient_accounts);
  set local role anon;
  perform set_config('request.jwt.claims','{}',true);
  assert public.video_room('join',link,guest,null,null)->>'state'='closed';
  assert public.video_room('profile_join',meeting,guest,null,null)->>'state'='closed';
end $$;
rollback;
