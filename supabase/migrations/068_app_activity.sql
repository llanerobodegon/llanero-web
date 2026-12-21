-- Aperturas de la tienda. Sin filas por evento ni datos de contacto.
begin;
create schema if not exists app_metrics;
revoke all on schema app_metrics from public, anon, authenticated;

create table app_metrics.visits (
  day date not null,
  visitor bytea not null,
  guest boolean not null,
  android integer not null default 0,
  ios integer not null default 0,
  primary key(day, visitor)
);
create table app_metrics.hours (
  day date not null, hour smallint not null, opens bigint not null,
  primary key(day,hour)
);
create table app_metrics.archive (
  period text not null check (period in ('day','month')),
  day date not null, visitors bigint not null, opens bigint not null,
  primary key(period,day)
);
revoke all on all tables in schema app_metrics from public, anon, authenticated;

create function public.record_app_open(p_platform text, p_guest uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  stamp timestamp := statement_timestamp() at time zone 'America/Caracas';
  account uuid := auth.uid();
  visitor_key bytea;
begin
  if p_platform is null or p_platform not in ('android','ios')
    or (account is null and p_guest is null) then
    raise exception 'Apertura inválida';
  end if;
  visitor_key := sha256(convert_to(case when account is null then 'guest:' || p_guest
    else 'user:' || account end, 'UTF8'));
  insert into app_metrics.visits as v(day,visitor,guest,android,ios)
    values(stamp::date,visitor_key,account is null,(p_platform='android')::int,(p_platform='ios')::int)
  on conflict(day,visitor) do update set android=v.android+excluded.android, ios=v.ios+excluded.ios;
  insert into app_metrics.hours as h values(stamp::date,extract(hour from stamp)::int,1)
    on conflict(day,hour) do update set opens=h.opens+1;
end $$;

-- El cierre mensual cuenta identidades distintas antes de borrar cualquier detalle.
create function app_metrics.compact() returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'America/Caracas')::date;
begin
  perform pg_advisory_xact_lock(680012);
  insert into app_metrics.archive
    select 'day',day,count(*),sum(android+ios) from app_metrics.visits v
    where day<today and not exists(select 1 from app_metrics.archive a where a.period='day' and a.day=v.day)
    group by day on conflict do nothing;
  insert into app_metrics.archive
    select 'month',date_trunc('month',day::timestamp)::date,count(distinct visitor),sum(android+ios)
    from app_metrics.visits v where day<date_trunc('month',today::timestamp)::date
      and not exists(select 1 from app_metrics.archive a where a.period='month'
        and a.day=date_trunc('month',v.day::timestamp)::date)
    group by 2 on conflict do nothing;
  delete from app_metrics.visits where day<today-89;
  delete from app_metrics.hours where day<today-89;
  delete from app_metrics.archive where period='day' and day<(today-interval '1 year')::date;
end $$;

create function public.manage_app_activity(p_action text, p_confirmation text default '')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.admin_panel_role() is distinct from 'admin' then raise insufficient_privilege; end if;
  if p_action='compact' then
    perform app_metrics.compact();
  elsif p_action='reset' and p_confirmation='REINICIAR' then
    perform pg_advisory_xact_lock(680012);
    truncate app_metrics.visits, app_metrics.hours, app_metrics.archive;
  else
    raise exception 'Confirma la operación';
  end if;
end $$;

create function public.app_activity_report(p_start date default null, p_end date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  today date := (statement_timestamp() at time zone 'America/Caracas')::date;
  first_day date := coalesce(p_start,today-6);
  last_day date := coalesce(p_end,today);
  month_start date := date_trunc('month',today::timestamp)::date;
  week_start date := date_trunc('week',today::timestamp)::date;
begin
  if public.admin_panel_role() is distinct from 'admin' then raise insufficient_privilege; end if;
  if first_day<today-89 or last_day>today or first_day>last_day then raise exception 'Rango inválido'; end if;
  return (
    with selected as (
      select * from app_metrics.visits where day between first_day and last_day
    ), daily as (
      select day,count(*) as visitors,sum(android+ios) as opens from selected group by day
    ), hours as (
      select hour,sum(opens) as opens from app_metrics.hours where day between first_day and last_day group by hour
    ), overview as (
      select count(*) filter(where day=today) as today,
        count(distinct visitor) filter(where day>=week_start) as week,
        count(distinct visitor) filter(where day>=month_start) as month,
        count(distinct visitor) filter(where day<month_start) as previous
      from app_metrics.visits where day>=(month_start-interval '1 month')::date
    )
    select jsonb_build_object(
      'date',today,'start',first_day,'end',last_day,'min',today-89,
      'overview',(select to_jsonb(o) from overview o),
      'totals',(select jsonb_build_object('visitors',count(distinct visitor),
        'guests',count(distinct visitor) filter(where guest),
        'accounts',count(distinct visitor) filter(where not guest),
        'android',coalesce(sum(android),0),'ios',coalesce(sum(ios),0)) from selected),
      'days',(select jsonb_agg(jsonb_build_object('day',first_day+n,'visitors',coalesce(d.visitors,0),
        'opens',coalesce(d.opens,0)) order by n) from generate_series(0,last_day-first_day) n
        left join daily d on d.day=first_day+n),
      'hours',(select jsonb_agg(coalesce(h.opens,0) order by n) from generate_series(0,23) n
        left join hours h on h.hour=n),
      'archive',coalesce((select jsonb_agg(to_jsonb(a) order by a.day desc, a.period)
        from app_metrics.archive a),'[]'::jsonb)
    )
  );
end $$;

revoke execute on function app_metrics.compact(), public.record_app_open(text,uuid),
 public.app_activity_report(date,date), public.manage_app_activity(text,text) from public,anon,authenticated;
grant execute on function public.record_app_open(text,uuid) to anon,authenticated;
grant execute on function public.app_activity_report(date,date),public.manage_app_activity(text,text) to authenticated;
-- 04:15 UTC = 00:15 en Caracas. pg_cron ya se usa en la migración 054.
select cron.schedule('llanero-activity-retention','15 4 * * *','select app_metrics.compact()');
notify pgrst, 'reload schema';
commit;
