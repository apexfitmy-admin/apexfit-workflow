-- APEXFIT: Push notifications (phone alerts) + Staff Commission + Claims + Leads + Agents + Attendance + HOD memos. Supersedes update-comm.sql and all earlier update files. Run once in Supabase > SQL Editor > New query.
create or replace function public.is_agent() returns boolean language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and coalesce(public.my_role(),'') = 'AGENT'
$$;
grant execute on function public.is_agent() to authenticated;
drop policy if exists docs_select on public.docs;
create policy docs_select on public.docs for select to authenticated using (
  case coll
    when 'fin' then public.is_admin()
    when 'config' then true
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'jobs' then public.is_member() and (not public.is_agent() or data->>'agentUid' = auth.uid()::text)
    when 'att' then public.is_member() and not public.is_agent()
    when 'leads' then public.is_member() and not public.is_agent()
    when 'claims' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    when 'comm' then public.is_admin() or path = 'comm/' || auth.uid()::text
    when 'push' then starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    when 'sys' then false
    else public.is_member()
  end);
create or replace function public.is_hod() returns boolean language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and coalesce((select (data->'members'->(auth.uid()::text)->>'hod')::boolean from public.docs where path='config/roles'),false)
$$;
grant execute on function public.is_hod() to authenticated;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;
create policy docs_insert on public.docs for insert to authenticated with check (
  case coll
    when 'fin' then public.is_admin()
    when 'config' then public.is_admin()
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'jobs' then public.is_member() and (not public.is_agent() or data->>'agentUid' = auth.uid()::text)
    when 'counters' then public.is_member()
    when 'leads' then public.is_member() and not public.is_agent()
    when 'claims' then public.is_admin() or (starts_with(split_part(path,'/',2), auth.uid()::text || '_') and data->>'st' = 'PENDING')
    when 'comm' then public.is_admin()
    when 'push' then starts_with(split_part(path,'/',2), auth.uid()::text || '_') and data->>'uid' = auth.uid()::text and (coalesce(data->>'owner','false') <> 'true' or public.is_owner())
    when 'imgs' then public.is_member()
    when 'memos' then public.is_admin() or public.is_hod()
    when 'memoreads' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    when 'att' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    else false
  end);
create policy docs_update on public.docs for update to authenticated using (
  case coll
    when 'fin' then public.is_admin()
    when 'config' then public.is_admin()
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'jobs' then public.is_member() and (not public.is_agent() or data->>'agentUid' = auth.uid()::text)
    when 'counters' then public.is_member()
    when 'leads' then public.is_member() and not public.is_agent()
    when 'claims' then public.is_admin()
    when 'comm' then public.is_admin()
    when 'push' then starts_with(split_part(path,'/',2), auth.uid()::text || '_') and data->>'uid' = auth.uid()::text and (coalesce(data->>'owner','false') <> 'true' or public.is_owner())
    when 'imgs' then public.is_member()
    when 'memos' then public.is_admin() or public.is_hod()
    when 'memoreads' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    when 'att' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    else false
  end) with check (coll <> 'jobs' or not public.is_agent() or data->>'agentUid' = auth.uid()::text);
create policy docs_delete on public.docs for delete to authenticated using (
  case coll
    when 'jobs' then public.is_admin()
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'fin' then public.is_admin()
    when 'config' then public.is_admin()
    when 'memos' then public.is_admin() or public.is_hod()
    when 'memoreads' then public.is_admin()
    when 'leads' then public.is_member() and not public.is_agent()
    when 'claims' then public.is_admin() or (starts_with(split_part(path,'/',2), auth.uid()::text || '_') and data->>'st' = 'PENDING')
    when 'comm' then public.is_admin()
    when 'push' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    when 'sys' then false
    when 'att' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    else public.is_member()
  end);
