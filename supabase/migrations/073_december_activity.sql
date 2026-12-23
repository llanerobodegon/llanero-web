begin;

-- Informe agregado de diciembre de 2026 en hora local. No se copian ni se
-- reconstruyen aperturas a partir de pedidos, perfiles o avisos.
create function public.december_activity_2026() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  first_day constant date := date '2026-12-01';
  last_day date := least(date '2026-12-31', (statement_timestamp() at time zone 'America/Caracas')::date);
  since_stamp timestamptz := first_day::timestamp at time zone 'America/Caracas';
  until_stamp timestamptz := (last_day+1)::timestamp at time zone 'America/Caracas';
begin
  if public.admin_panel_role() is distinct from 'admin' then raise insufficient_privilege; end if;
  if last_day < first_day then return null; end if;
  return (
    with registrations as (
      select (u.created_at at time zone 'America/Caracas')::date as day, count(*) as n
      from public.users u join public.roles r on r.id=u.role_id
      where r.name='customer' and u.created_at>=since_stamp and u.created_at<until_stamp group by 1
    ), orders_by_day as (
      select (o.created_at at time zone 'America/Caracas')::date as day,count(*) as n
      from public.orders o where o.created_at>=since_stamp and o.created_at<until_stamp group by 1
    ), seen as (
      select (recorded_at at time zone 'America/Caracas')::date as day,user_id
      from public.home_popup_activity where event='view' and recorded_at>=since_stamp and recorded_at<until_stamp
    ), visits as (
      select day,visitor,android+ios as n from app_metrics.visits
      where day between date '2026-12-21' and last_day
    ), daily as (
      select day,count(*) as visitors,sum(n) as opens from visits group by day
    ), days as (
      select d.day,coalesce(c.n,0) as customers,coalesce(o.n,0) as orders,
        case when d.day>=date '2026-12-13' then (select count(distinct user_id) from seen where day=d.day) end as viewers,
        case when d.day>=date '2026-12-21' then coalesce(a.visitors,v.visitors) end as visitors,
        case when d.day>=date '2026-12-21' then coalesce(a.opens,v.opens) end as opens
      from (select first_day+i as day from generate_series(0,last_day-first_day) as i) d
      left join registrations c using(day) left join orders_by_day o using(day)
      left join daily v using(day)
      left join app_metrics.archive a on a.period='day' and a.day=d.day
    )
    select jsonb_build_object(
      'end',last_day,'days',jsonb_agg(to_jsonb(days) order by day desc),
      'customers',sum(customers),'orders',sum(orders),
      'viewers',case when last_day>=date '2026-12-13' then (select count(distinct user_id) from seen) end,
      'visitors',coalesce((select visitors from app_metrics.archive where period='month' and day=first_day),
        (select nullif(count(distinct visitor),0) from visits)),
      'opens',coalesce((select opens from app_metrics.archive where period='month' and day=first_day),sum(opens))
    ) from days
  );
end $$;
revoke all on function public.december_activity_2026() from public,anon;
grant execute on function public.december_activity_2026() to authenticated;
notify pgrst, 'reload schema';
commit;
