-- APEXFIT: call the push Edge Function (clever-api) when a job changes stage, designer or payment check.
-- Replaces the Database Webhook. Run once in Supabase > SQL Editor > New query.
create extension if not exists pg_net;
create or replace function public.apx_push_hook() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.coll = 'jobs' and (tg_op = 'INSERT'
     or old.data->>'stage' is distinct from new.data->>'stage'
     or old.data->>'payChk' is distinct from new.data->>'payChk'
     or old.data->>'designer' is distinct from new.data->>'designer') then
    perform net.http_post(
      url := 'https://hscspnpydfmavsajfppn.supabase.co/functions/v1/clever-api',
      body := jsonb_build_object('type', tg_op, 'table', 'docs',
                'record', jsonb_build_object('path', new.path, 'coll', new.coll, 'data', new.data),
                'old_record', case when tg_op = 'UPDATE' then jsonb_build_object('path', old.path, 'coll', old.coll, 'data', old.data) else null end),
      headers := '{"Content-Type":"application/json"}'::jsonb,
      timeout_milliseconds := 5000);
  end if;
  return new;
end $$;
drop trigger if exists apx_push on public.docs;
create trigger apx_push after insert or update on public.docs for each row execute function public.apx_push_hook();
