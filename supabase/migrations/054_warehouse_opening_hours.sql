begin;

create table public.warehouse_opening_hours (
  warehouse_id uuid primary key references public.warehouses(id) on delete cascade,
  enabled boolean not null default false,
  hours jsonb not null default '[]'::jsonb,
  override_open boolean,
  override_until timestamptz,
  check ((override_open is null) = (override_until is null))
);

alter table public.warehouse_opening_hours enable row level security;
revoke all on public.warehouse_opening_hours from public, anon, authenticated;

-- ISO weekdays (Monday = 1). An end before the start closes on the following day.
create function public.warehouse_hours_at(p_hours jsonb, p_at timestamptz)
returns table (is_open boolean, next_at timestamptz)
language sql stable set search_path = ''
as $$
  with local_days as (
    select (p_at at time zone 'America/Caracas')::date + d.offset_day as local_day
    from generate_series(-1, 8) as d(offset_day)
  ), windows as (
    select
      (d.local_day + make_interval(mins => h.opens)) at time zone 'America/Caracas' as opens_at,
      (d.local_day + make_interval(mins => h.closes + case when h.closes < h.opens then 1440 else 0 end))
        at time zone 'America/Caracas' as closes_at
    from local_days d join jsonb_to_recordset(p_hours) h(day int, opens int, closes int)
      on h.day = extract(isodow from d.local_day)
  ), boundaries as (
    select opens_at as at from windows union select closes_at from windows
  )
  select exists(select 1 from windows w where w.opens_at <= p_at and p_at < w.closes_at),
    (select min(b.at) from boundaries b where b.at > p_at and
      exists(select 1 from windows w where w.opens_at <= b.at and b.at < w.closes_at)
      is distinct from exists(select 1 from windows w where w.opens_at < b.at and b.at <= w.closes_at));
$$;

create function public.store_allows_orders()
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists(select 1 from public.store_settings s where s.key = 'store_open' and s.value = 'false');
$$;

create function public.warehouse_accepts_orders(p_warehouse_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select w.is_active and public.store_allows_orders() and case
      when not coalesce(h.enabled, false) then coalesce(w.is_open, true)
      when h.override_until > statement_timestamp() then h.override_open
      else (select s.is_open from public.warehouse_hours_at(h.hours, statement_timestamp()) s)
    end
    from public.warehouses w left join public.warehouse_opening_hours h on h.warehouse_id = w.id
    where w.id = p_warehouse_id
  ), false);
$$;

-- Guard all insert paths, including older clients.
create function public.check_order_opening_hours()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not public.warehouse_accepts_orders(new.warehouse_id) then
    raise exception 'El bodegón está cerrado; podrás pedir cuando abra' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger check_order_opening_hours before insert on public.orders
for each row execute function public.check_order_opening_hours();

-- Checkout should use the current schedule instead of waiting for the visible state to sync.
do $$
declare
  entry record;
  source text;
  old_check constant text := 'if not coalesce(v_warehouse.is_open, true) then';
begin
  for entry in
    select p.oid from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('create_order', 'create_order_with_box_return')
  loop
    source := pg_get_functiondef(entry.oid);
    if strpos(source, old_check) > 0 then
      execute replace(source, old_check, 'if not public.warehouse_accepts_orders(v_warehouse.id) then');
    end if;
  end loop;
end;
$$;

create function public.sync_warehouse_opening_hours()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('warehouse-opening-hours', 0));
  update public.warehouse_opening_hours
  set override_open = null, override_until = null
  where override_until <= statement_timestamp();

  update public.warehouses w
  set is_open = s.should_open
  from (
    select h.warehouse_id, public.store_allows_orders() and coalesce(h.override_open, t.is_open) as should_open
    from public.warehouse_opening_hours h
    cross join lateral public.warehouse_hours_at(h.hours, statement_timestamp()) t
    where h.enabled
  ) s
  where w.id = s.warehouse_id and w.is_open is distinct from s.should_open;
end;
$$;

create function public.get_warehouse_opening_hours()
returns table (
  warehouse_id uuid, enabled boolean, hours jsonb, is_open boolean, next_at timestamptz
)
language sql stable security definer set search_path = ''
as $$
  select h.warehouse_id, h.enabled, h.hours,
    public.warehouse_accepts_orders(h.warehouse_id),
    case when h.enabled and w.is_active and public.store_allows_orders() then
      case when h.override_until > statement_timestamp() and h.override_open is distinct from t.is_open
        then (select after_override.next_at from public.warehouse_hours_at(h.hours, h.override_until) after_override)
        else t.next_at end
    end
  from public.warehouse_opening_hours h join public.warehouses w on w.id = h.warehouse_id
  cross join lateral public.warehouse_hours_at(h.hours, statement_timestamp()) t
  where public.is_admin();
$$;

create function public.save_warehouse_opening_hours(p_warehouse_id uuid, p_enabled boolean, p_hours jsonb)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Acceso denegado' using errcode = '42501'; end if;
  if p_enabled is null or jsonb_typeof(p_hours) is distinct from 'array' then
    raise exception 'Horario no válido' using errcode = '22023';
  end if;
  if jsonb_array_length(p_hours) > 7 or (p_enabled and jsonb_array_length(p_hours) = 0)
     or exists (
       select 1 from jsonb_to_recordset(p_hours) h(day int, opens int, closes int)
       where h.day is null or h.day not between 1 and 7
         or h.opens is null or h.opens not between 0 and 1439
         or h.closes is null or h.closes not between 0 and 1439 or h.opens = h.closes
     ) or exists (
       select 1 from jsonb_to_recordset(p_hours) h(day int) group by h.day having count(*) > 1
     ) then raise exception 'Revisa los días y las horas del horario' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(hashtextextended('warehouse-opening-hours', 0));
  insert into public.warehouse_opening_hours(warehouse_id, enabled, hours)
  values (p_warehouse_id, p_enabled, p_hours)
  on conflict (warehouse_id) do update
  set enabled = excluded.enabled, hours = excluded.hours, override_open = null, override_until = null;
  perform public.sync_warehouse_opening_hours();
end;
$$;

create function public.set_warehouse_opening_override(p_warehouse_id uuid, p_open boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  next_change timestamptz;
begin
  if not (public.is_admin() or (public.is_manager() and public.is_warehouse_manager(p_warehouse_id))) then
    raise exception 'Acceso denegado' using errcode = '42501';
  end if;
  if p_open is null then raise exception 'Estado no válido' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('warehouse-opening-hours', 0));
  if p_open and not public.store_allows_orders() then
    raise exception 'Activa primero la apertura general de la tienda' using errcode = 'P0001';
  end if;

  select t.next_at into next_change from public.warehouse_opening_hours h
  cross join lateral public.warehouse_hours_at(h.hours, statement_timestamp()) t
  where h.warehouse_id = p_warehouse_id and h.enabled;
  if found then
    update public.warehouse_opening_hours
    set override_open = p_open, override_until = coalesce(next_change, statement_timestamp() + interval '7 days')
    where warehouse_id = p_warehouse_id;
  end if;
  update public.warehouses set is_open = p_open where id = p_warehouse_id and is_open is distinct from p_open;
end;
$$;

create function public.set_store_opening(p_open boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Acceso denegado' using errcode = '42501'; end if;
  if p_open is null then raise exception 'Estado no válido' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('warehouse-opening-hours', 0));
  insert into public.store_settings(key, value) values ('store_open', p_open::text)
  on conflict (key) do update set value = excluded.value, updated_at = now();

  update public.warehouses w set is_open = p_open
  where w.is_open is distinct from p_open and not exists (
    select 1 from public.warehouse_opening_hours h where h.warehouse_id = w.id and h.enabled
  );
  perform public.sync_warehouse_opening_hours();
end;
$$;

revoke all on function public.warehouse_hours_at(jsonb, timestamptz), public.store_allows_orders(),
  public.warehouse_accepts_orders(uuid), public.check_order_opening_hours(),
  public.sync_warehouse_opening_hours(), public.get_warehouse_opening_hours(),
  public.save_warehouse_opening_hours(uuid, boolean, jsonb), public.set_warehouse_opening_override(uuid, boolean),
  public.set_store_opening(boolean) from public, anon, authenticated;
grant execute on function public.get_warehouse_opening_hours(),
  public.save_warehouse_opening_hours(uuid, boolean, jsonb), public.set_warehouse_opening_override(uuid, boolean),
  public.set_store_opening(boolean) to authenticated;

select cron.schedule('sync-warehouse-opening-hours', '* * * * *', 'select public.sync_warehouse_opening_hours()');

commit;
