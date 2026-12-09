-- APEXFIT: memo feature (run once in Supabase > SQL Editor)
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;
create policy docs_insert on public.docs for insert to authenticated with check (
  case coll
    when 'fin' then public.is_admin()
    when 'config' then public.is_admin()
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'jobs' then public.is_member()
    when 'counters' then public.is_member()
    when 'imgs' then public.is_member()
    when 'memos' then public.is_admin()
    when 'memoreads' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    else false
  end);
create policy docs_update on public.docs for update to authenticated using (
  case coll
    when 'fin' then public.is_admin()
    when 'config' then public.is_admin()
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'jobs' then public.is_member()
    when 'counters' then public.is_member()
    when 'imgs' then public.is_member()
    when 'memos' then public.is_admin()
    when 'memoreads' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    else false
  end) with check (true);
create policy docs_delete on public.docs for delete to authenticated using (
  case coll
    when 'jobs' then public.is_admin()
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'fin' then public.is_admin()
    when 'config' then public.is_admin()
    when 'memos' then public.is_admin()
    when 'memoreads' then public.is_admin()
    else public.is_member()
  end);
