-- our-vision: private storage for exactly two people.
-- First add your two users (Authentication > Users > Add user), then run this whole file once.
create table if not exists public.members (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.members enable row level security;   -- no policies: nobody can read or change it from the site
revoke all on public.members from anon, authenticated;

do $$ declare n int; begin
  select count(*) into n from auth.users;
  if n <> 2 then raise exception 'Expected exactly 2 users but found %. Fix Authentication > Users, then run this again.', n; end if;
  insert into public.members select id from auth.users on conflict do nothing;
end $$;

create or replace function public.is_member() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.members where user_id = auth.uid()) $$;
revoke all on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;

create table if not exists public.docs (
  col text not null check (col in ('profiles','spreads','pins','wishes','flowers','hints','cds','letters','kisses','meta')),
  id text not null check (length(id) between 1 and 80),
  data jsonb not null check (jsonb_typeof(data) = 'object' and length(data::text) < 60000),
  updated_at timestamptz not null default now(),
  primary key (col, id)
);
alter table public.docs enable row level security;
revoke all on public.docs from anon;
grant select, insert, update, delete on public.docs to authenticated;
drop policy if exists "only us" on public.docs;
create policy "only us" on public.docs for all to authenticated using ((select public.is_member())) with check ((select public.is_member()));

-- change some fields of a saved item without touching the rest
create or replace function public.merge_doc(c text, i text, patch jsonb) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.docs set updated_at = now(), data = data || patch ||
    case when patch ? 'loves' then jsonb_build_object('loves', coalesce(data->'loves', '{}'::jsonb) || (patch->'loves')) else '{}'::jsonb end
  where col = c and id = i;
  return found;
end $$;
revoke all on function public.merge_doc(text, text, jsonb) from public, anon;
grant execute on function public.merge_doc(text, text, jsonb) to authenticated;

do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'docs')
  then alter publication supabase_realtime add table public.docs; end if;
end $$;

insert into storage.buckets (id, name, public) values ('book', 'book', false) on conflict (id) do update set public = false;
drop policy if exists "our files" on storage.objects;
create policy "our files" on storage.objects for all to authenticated
  using (bucket_id = 'book' and (select public.is_member())) with check (bucket_id = 'book' and (select public.is_member()));
