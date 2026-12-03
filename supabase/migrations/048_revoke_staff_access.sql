begin;

-- Staff access requires both an active profile and the live session behind the JWT.
create function public.staff_session_allowed()
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1
    from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and r.name in ('admin', 'manager')
      and (u.is_active is not true or not exists (
        select 1 from auth.sessions s
        where s.user_id = u.id and s.id = nullif(auth.jwt()->>'session_id', '')::uuid
      ))
  );
$$;

revoke all on function public.staff_session_allowed() from public, anon;
grant execute on function public.staff_session_allowed() to authenticated;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.staff_session_allowed() and exists (
    select 1 from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and r.name = 'admin'
  );
$$;

create or replace function public.is_manager_or_admin()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.staff_session_allowed() and exists (
    select 1 from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and r.name in ('admin', 'manager')
  );
$$;

create or replace function public.is_manager()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.staff_session_allowed() and exists (
    select 1 from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and r.name = 'manager'
  );
$$;

create or replace function public.is_warehouse_manager(warehouse_uuid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.staff_session_allowed() and exists (
    select 1 from public.warehouse_users wu
    where wu.warehouse_id = warehouse_uuid and wu.user_id = auth.uid()
  );
$$;

-- Keep the existing role and warehouse rules. Storage already calls is_manager_or_admin()
-- for staff operations, so the role helper also covers that path.
do $$
declare
  relation record;
begin
  for relation in
    select n.nspname, c.relname
    from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where c.relkind in ('r', 'p') and c.relrowsecurity and n.nspname = 'public'
  loop
    execute format(
      'create policy staff_session_required on %I.%I as restrictive for all to authenticated using ((select public.staff_session_allowed())) with check ((select public.staff_session_allowed()))',
      relation.nspname, relation.relname
    );
  end loop;
end;
$$;

create or replace function public.protect_user_privileged_columns()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if (new.role_id, new.is_active, new.email) is distinct from (old.role_id, old.is_active, old.email)
       and not public.is_admin() then
      raise exception 'Solo un administrador activo puede cambiar el acceso de una cuenta' using errcode = '42501';
    end if;
    if new.delivery_status is distinct from old.delivery_status and not public.is_manager_or_admin() then
      raise exception 'No puedes modificar estos datos' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create function public.clear_revoked_staff_sessions()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.roles where id in (old.role_id, new.role_id) and name in ('admin', 'manager')
  ) then
    return new;
  end if;
  delete from public.admin_web_push_subscriptions where user_id = new.id;
  delete from auth.sessions where user_id = new.id;
  if to_regclass('public.product_photo_transfers') is not null then
    delete from public.product_photo_transfers where user_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.clear_revoked_staff_sessions() from public, anon, authenticated;

create trigger clear_revoked_staff_sessions
after update of is_active on public.users
for each row when (new.is_active is not true)
execute function public.clear_revoked_staff_sessions();

create function public.revoke_staff_access(p_user_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Solo un administrador activo puede retirar el acceso' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'No puedes retirar el acceso de tu propia cuenta' using errcode = '22023';
  end if;

  update public.users u set is_active = false
  from public.roles r
  where u.id = p_user_id and r.id = u.role_id and r.name in ('admin', 'manager');
  if not found then
    raise exception 'No se encontró el miembro del equipo' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.revoke_staff_access(uuid) from public, anon;
grant execute on function public.revoke_staff_access(uuid) to authenticated;

commit;
