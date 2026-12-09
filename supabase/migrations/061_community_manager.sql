begin;

create table public.community_publications (
  id uuid primary key default gen_random_uuid(),
  publication_date date not null,
  template text not null check (template in ('app', 'product', 'promotion', 'guide', 'seasonal')),
  status text not null default 'draft' check (status in ('draft', 'approved', 'published')),
  title text not null check (char_length(btrim(title)) between 1 and 85),
  subtitle text not null default '' check (char_length(subtitle) <= 125),
  cta text not null default '' check (char_length(cta) <= 75),
  caption text not null default '' check (char_length(caption) <= 2200),
  image_url text not null default '' check (char_length(image_url) <= 2048),
  created_at timestamptz not null default now()
);

create index community_publications_date_idx
on public.community_publications (publication_date, created_at);

create table public.community_saved_texts (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  body text not null check (char_length(btrim(body)) between 1 and 2200)
);

alter table public.community_publications enable row level security;
alter table public.community_saved_texts enable row level security;

revoke all on public.community_publications, public.community_saved_texts from anon, authenticated;
grant select, insert, update, delete on public.community_publications, public.community_saved_texts to authenticated;

create policy "Admins manage community publications"
on public.community_publications for all to authenticated
using ((select public.admin_panel_role()) = 'admin')
with check ((select public.admin_panel_role()) = 'admin');

create policy "Admins manage community texts"
on public.community_saved_texts for all to authenticated
using ((select public.admin_panel_role()) = 'admin')
with check ((select public.admin_panel_role()) = 'admin');

create policy "Only admins upload community artwork"
on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'admin-app' or split_part(name, '/', 1) <> 'community'
  or (select public.admin_panel_role()) = 'admin');

create policy "Only admins update community artwork"
on storage.objects as restrictive for update to authenticated
using (bucket_id <> 'admin-app' or split_part(name, '/', 1) <> 'community'
  or (select public.admin_panel_role()) = 'admin')
with check (bucket_id <> 'admin-app' or split_part(name, '/', 1) <> 'community'
  or (select public.admin_panel_role()) = 'admin');

create policy "Only admins remove community artwork"
on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'admin-app' or split_part(name, '/', 1) <> 'community'
  or (select public.admin_panel_role()) = 'admin');

commit;
