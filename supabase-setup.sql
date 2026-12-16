-- CREVO: جداول العمل المشترك وصلاحياتها (تُشغّل مرة واحدة في SQL Editor)
create table if not exists public.books (
id text primary key,
data jsonb not null,
revision integer not null default 0,
updated_at timestamptz not null default now(),
updated_by text
);
create table if not exists public.members (
email text primary key check (email = lower(email)),
role text not null default 'member' check (role in ('owner','member')),
added_at timestamptz not null default now()
);
alter table public.books enable row level security;
alter table public.members enable row level security;
create or replace function public.my_email() returns text language sql stable as $$ select lower(coalesce(auth.jwt()->>'email','')) $$;
create or replace function public.is_member() returns boolean language sql stable security definer set search_path = public as $$ select exists(select 1 from public.members where email = public.my_email()) $$;
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = public as $$ select exists(select 1 from public.members where email = public.my_email() and role = 'owner') $$;
create or replace function public.claim_owner() returns text language plpgsql security definer set search_path = public as $$
declare e text := public.my_email();
begin
if e = '' then raise exception 'not signed in'; end if;
if not exists(select 1 from public.members where role = 'owner') then
insert into public.members(email, role) values (e, 'owner') on conflict (email) do update set role = 'owner';
end if;
return (select role from public.members where email = e);
end $$;
create or replace function public.save_book(p_id text, p_data jsonb, p_expected integer) returns integer language plpgsql security definer set search_path = public as $$
declare cur integer;
begin
if not public.is_member() then raise exception 'not allowed'; end if;
select revision into cur from public.books where id = p_id for update;
if cur is null then
insert into public.books(id, data, revision, updated_by) values (p_id, p_data, 1, public.my_email());
return 1;
end if;
if cur <> p_expected then return -cur; end if;
update public.books set data = p_data, revision = cur + 1, updated_at = now(), updated_by = public.my_email() where id = p_id;
return cur + 1;
end $$;
revoke all on function public.claim_owner() from public, anon;
revoke all on function public.save_book(text, jsonb, integer) from public, anon;
grant execute on function public.claim_owner() to authenticated;
grant execute on function public.save_book(text, jsonb, integer) to authenticated;
grant execute on function public.my_email() to authenticated;
grant execute on function public.is_member() to authenticated;
grant execute on function public.is_owner() to authenticated;
grant select on public.books to authenticated;
grant select, insert, delete on public.members to authenticated;
drop policy if exists books_read on public.books;
create policy books_read on public.books for select to authenticated using (public.is_member());
drop policy if exists members_read on public.members;
create policy members_read on public.members for select to authenticated using (public.is_member());
drop policy if exists members_add on public.members;
create policy members_add on public.members for insert to authenticated with check (public.is_owner() and role = 'member');
drop policy if exists members_remove on public.members;
create policy members_remove on public.members for delete to authenticated using (public.is_owner() and role <> 'owner');
do $$ begin
if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'books') then
alter publication supabase_realtime add table public.books;
end if;
end $$;
select 'CREVO setup done' as result;
