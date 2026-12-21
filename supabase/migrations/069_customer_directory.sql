begin;

-- No se duplican los datos de contacto. Si cambian, vuelven a aparecer como pendientes.
create table public.customer_list_archive (
  user_id uuid primary key references public.users(id) on delete cascade,
  contact_version text not null,
  archived_at timestamptz not null default now()
);
alter table public.customer_list_archive enable row level security;
revoke all on public.customer_list_archive from public, anon, authenticated;

create view public.customer_directory_internal as
select u.id, coalesce(u.first_name,'') as "firstName", coalesce(u.last_name,'') as "lastName",
  coalesce(u.email,'') as email, u.created_at as "createdAt",
  case when nullif(trim(u.phone),'') is null then ''
       else concat_ws('-',nullif(trim(u.phone_code::text),''),trim(u.phone)) end as phone,
  encode(sha256(convert_to(jsonb_build_array(u.id,u.first_name,u.last_name,u.email,u.phone_code,u.phone)::text,'UTF8')),'hex') as version
from public.users u join public.roles r on r.id=u.role_id where r.name='customer';
revoke all on public.customer_directory_internal from public, anon, authenticated;

create function public.customer_directory(p_warehouse uuid, p_search text, p_archive boolean,
  p_offset int, p_limit int) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  term text := lower(trim(coalesce(p_search,'')));
begin
  if public.admin_panel_role() is distinct from 'admin' then raise insufficient_privilege; end if;
  if p_offset is null or p_offset<0 or p_limit is null or p_limit not between 0 and 100 then
    raise exception 'Paginación inválida';
  end if;
  return (
    with matches as materialized (
      select c.* from public.customer_directory_internal c
      left join public.customer_list_archive a on a.user_id=c.id and a.contact_version=c.version
      where (a.user_id is not null)=p_archive
        and (p_warehouse is null or exists(select 1 from public.orders o
          where o.user_id=c.id and o.warehouse_id=p_warehouse))
        and (term='' or strpos(lower(concat_ws(' ',c."firstName",c."lastName",c.email)),term)>0
          or (term ~ '^[0-9 ()+-]+$' and regexp_replace(term,'[^0-9]','','g')<>''
          and strpos(replace(c.phone,'-',''),regexp_replace(term,'[^0-9]','','g'))>0))
    ), items as (
      select * from matches order by "createdAt" desc,id offset p_offset limit nullif(p_limit,0)
    )
    select jsonb_build_object('totalCount',(select count(*) from matches),
      'data',coalesce((select jsonb_agg(to_jsonb(i) order by i."createdAt" desc,i.id) from items i),'[]'::jsonb))
  );
end $$;

create function public.archive_exported_customers(p_export jsonb,p_confirmation text) returns integer
language plpgsql security definer set search_path='' as $$
declare
  affected integer;
begin
  if public.admin_panel_role() is distinct from 'admin' then raise insufficient_privilege; end if;
  if p_confirmation is distinct from 'LIMPIAR' or jsonb_typeof(p_export) is distinct from 'array' then
    raise exception 'Confirma la limpieza';
  end if;
  insert into public.customer_list_archive as old(user_id,contact_version)
    select distinct c.id,c.version from jsonb_to_recordset(p_export) as e(id uuid,version text)
    join public.customer_directory_internal c on c.id=e.id and c.version=e.version
    order by c.id
    on conflict(user_id) do update set contact_version=excluded.contact_version,archived_at=now()
      where old.contact_version<>excluded.contact_version;
  get diagnostics affected = row_count;
  return affected;
end $$;

revoke execute on function public.customer_directory(uuid,text,boolean,int,int),
 public.archive_exported_customers(jsonb,text) from public,anon,authenticated;
grant execute on function public.customer_directory(uuid,text,boolean,int,int),
 public.archive_exported_customers(jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
