-- APEXFIT Workflow: Supabase setup. Run once in Supabase > SQL Editor.
-- 1) Change OWNER_EMAIL below to the owner's login email (this person is always Account / admin).
-- 2) Run the whole file.

-- ---------- owner ----------
create table if not exists public.app_owner (email text primary key);
insert into public.app_owner(email) values (lower('OWNER_EMAIL')) on conflict do nothing;
alter table public.app_owner enable row level security; -- no policies: nobody reads it from the browser

-- ---------- documents (jobs, config, fin, requests, counters, imgs) ----------
create table if not exists public.docs (
  path text primary key check (path ~ '^[a-z]+/[A-Za-z0-9_-]+$'),
  coll text generated always as (split_part(path,'/',1)) stored,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create index if not exists docs_coll_idx on public.docs(coll);
alter table public.docs replica identity full;

-- ---------- staff emails (shown to Account in the Team tab) ----------
create table if not exists public.profiles (id uuid primary key references auth.users(id) on delete cascade, email text);
insert into public.profiles(id,email) select id,email from auth.users on conflict do nothing;
create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.profiles(id,email) values (new.id,new.email) on conflict (id) do update set email=excluded.email; return new; end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------- role helpers ----------
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path=public as $$
  select exists(select 1 from public.app_owner where email = lower(coalesce(auth.jwt()->>'email','')))
$$;
create or replace function public.my_role() returns text language sql stable security definer set search_path=public as $$
  select data->'members'->(auth.uid()::text)->>'role' from public.docs where path='config/roles'
$$;
create or replace function public.is_member() returns boolean language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and (public.is_owner() or public.my_role() is not null)
$$;
create or replace function public.is_admin() returns boolean language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and (public.is_owner() or public.my_role() in ('ACCOUNT','ADMIN'))
$$;
grant execute on function public.is_owner(), public.is_member(), public.is_admin(), public.my_role() to authenticated;
create or replace function public.is_hod() returns boolean language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and coalesce((select (data->'members'->(auth.uid()::text)->>'hod')::boolean from public.docs where path='config/roles'),false)
$$;
grant execute on function public.is_hod() to authenticated;

-- ---------- row level security ----------
alter table public.docs enable row level security;
alter table public.profiles enable row level security;
drop policy if exists docs_select on public.docs;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
drop policy if exists docs_delete on public.docs;
drop policy if exists profiles_select on public.profiles;

-- read: work data for approved staff; purchase cost (fin) only for Account; config for any signed-in user;
--       access requests: Account sees all, each person sees their own
create policy docs_select on public.docs for select to authenticated using (
  case coll
    when 'fin' then public.is_admin()
    when 'config' then true
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    else public.is_member()
  end);
create policy docs_insert on public.docs for insert to authenticated with check (
  case coll
    when 'fin' then public.is_admin()
    when 'config' then public.is_admin()
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'jobs' then public.is_member()
    when 'counters' then public.is_member()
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
    when 'jobs' then public.is_member()
    when 'counters' then public.is_member()
    when 'imgs' then public.is_member()
    when 'memos' then public.is_admin() or public.is_hod()
    when 'memoreads' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    when 'att' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    else false
  end) with check (true);
create policy docs_delete on public.docs for delete to authenticated using (
  case coll
    when 'jobs' then public.is_admin()
    when 'requests' then public.is_admin() or path = 'requests/' || auth.uid()::text
    when 'fin' then public.is_admin()
    when 'config' then public.is_admin()
    when 'memos' then public.is_admin() or public.is_hod()
    when 'memoreads' then public.is_admin()
    when 'att' then public.is_admin() or starts_with(split_part(path,'/',2), auth.uid()::text || '_')
    else public.is_member()
  end);
create policy profiles_select on public.profiles for select to authenticated using (public.is_admin() or id = auth.uid());

-- ---------- API access (needed when "Grant API access to new tables automatically" is off) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select on public.profiles to authenticated;

-- ---------- realtime ----------
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename='docs') then
    alter publication supabase_realtime add table public.docs;
  end if;
end $$;

-- ---------- storage: public bucket "images" (random file names), upload by approved staff ----------
insert into storage.buckets (id,name,public) values ('images','images',true) on conflict (id) do update set public=true;
drop policy if exists images_insert on storage.objects;
create policy images_insert on storage.objects for insert to authenticated with check (bucket_id='images' and public.is_member());
