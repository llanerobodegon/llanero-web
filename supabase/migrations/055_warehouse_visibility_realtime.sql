begin;

create table public.warehouse_visibility_revision (
  singleton boolean primary key default true check (singleton),
  revision bigint not null default 0
);

insert into public.warehouse_visibility_revision default values;

alter table public.warehouse_visibility_revision enable row level security;
revoke all on public.warehouse_visibility_revision from public, anon, authenticated;
grant select on public.warehouse_visibility_revision to authenticated;
create policy "Signed-in users can read warehouse visibility revision"
on public.warehouse_visibility_revision for select to authenticated
using (true);

alter publication supabase_realtime add table public.warehouse_visibility_revision;

create function public.signal_warehouse_visibility_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.warehouse_visibility_revision
  set revision = revision + 1
  where singleton;
  return null;
end;
$$;

revoke all on function public.signal_warehouse_visibility_change() from public, anon, authenticated;

create trigger signal_warehouse_visibility_change
after update of is_active on public.warehouses
for each row when (old.is_active is distinct from new.is_active)
execute function public.signal_warehouse_visibility_change();

commit;
