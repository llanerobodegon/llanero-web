begin;

create function public.seller_order_delivery_options(p_order_id uuid)
returns table (id uuid, first_name text, last_name text, is_current boolean)
language sql stable security definer set search_path = ''
as $$
  select u.id, u.first_name::text, u.last_name::text, coalesce(u.id = o.delivery_person_id, false)
  from public.orders o
  join public.users u on u.id = o.delivery_person_id or (
    u.is_active and u.delivery_status = 'available' and exists (
      select 1 from public.warehouse_users wu where wu.user_id = u.id and wu.warehouse_id = o.warehouse_id
    )
  )
  join public.roles r on r.id = u.role_id and r.name = 'delivery'
  where o.id = p_order_id and o.delivery_type = 'delivery' and public.seller_at(o.warehouse_id)
  order by u.first_name, u.last_name, u.id;
$$;

revoke all on function public.seller_order_delivery_options(uuid) from public, anon;
grant execute on function public.seller_order_delivery_options(uuid) to authenticated;

create or replace function public.protect_seller_order_changes()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  allowed text[] := array['status', 'payment_status', 'updated_at', 'confirmed_at',
    'delivered_at', 'cancelled_at', 'cancellation_reason', 'delivery_person_id'];
begin
  if public.admin_panel_role() is distinct from 'seller' then
    return new;
  end if;
  if (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Solo puedes cambiar el estado, el pago y el repartidor' using errcode = '42501';
  end if;
  if new.delivery_person_id is distinct from old.delivery_person_id then
    if old.delivery_type <> 'delivery' or not public.seller_at(old.warehouse_id) then
      raise exception 'No puedes asignar un repartidor a este pedido' using errcode = '42501';
    end if;
    if new.delivery_person_id is not null then
      perform 1 from public.users u
      join public.roles r on r.id = u.role_id
      join public.warehouse_users wu on wu.user_id = u.id and wu.warehouse_id = old.warehouse_id
      where u.id = new.delivery_person_id and r.name = 'delivery' and u.is_active
        and u.delivery_status = 'available'
      for share of u, wu;
      if not found then
        raise exception 'El repartidor debe estar disponible y asignado a este bodegón' using errcode = '42501';
      end if;
    end if;
  end if;
  return new;
end;
$$;

commit;
