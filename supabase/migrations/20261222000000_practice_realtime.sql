-- Existing SELECT policies restrict Realtime events to their owner.
do $$
declare
  practice_table text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'A publicação supabase_realtime deve existir neste ambiente.';
  end if;
  foreach practice_table in array array['patients', 'sessions'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = practice_table
    ) then
      execute format('alter publication supabase_realtime add table public.%I', practice_table);
    end if;
  end loop;
end $$;
