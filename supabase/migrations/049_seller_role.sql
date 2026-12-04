begin;

insert into public.roles (name, description)
values ('seller', 'Vendedora - atiende pedidos y pagos de sus bodegones')
on conflict (name) do nothing;

create function public.admin_panel_role()
returns text language sql stable security definer set search_path = ''
as $$
  select r.name::text
  from public.users u join public.roles r on r.id = u.role_id
  where u.id = auth.uid() and u.is_active
    and r.name in ('admin', 'manager', 'seller') and public.staff_session_allowed();
$$;

create function public.seller_at(p_warehouse_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.admin_panel_role() = 'seller' and exists (
    select 1 from public.warehouse_users wu
    where wu.user_id = auth.uid() and wu.warehouse_id = p_warehouse_id
  );
$$;

revoke all on function public.admin_panel_role(), public.seller_at(uuid) from public, anon;
grant execute on function public.admin_panel_role(), public.seller_at(uuid) to authenticated;

create policy "Sellers read assigned orders" on public.orders
for select to authenticated using (public.seller_at(warehouse_id));
create policy "Sellers only access assigned orders" on public.orders
as restrictive for all to authenticated using (
  (select public.admin_panel_role()) is distinct from 'seller' or public.seller_at(warehouse_id)
) with check (
  (select public.admin_panel_role()) is distinct from 'seller' or public.seller_at(warehouse_id)
);
create policy "Sellers update assigned orders" on public.orders
for update to authenticated using (public.seller_at(warehouse_id))
with check (public.seller_at(warehouse_id));
create policy "Sellers read assigned order lines" on public.order_items
for select to authenticated using (exists (
  select 1 from public.orders o where o.id = order_id and public.seller_at(o.warehouse_id)
));
create policy "Sellers read customers of assigned orders" on public.users
for select to authenticated using (
  (select public.admin_panel_role()) = 'seller' and public.is_customer_of_manager_warehouse(id)
);
create policy "Sellers read addresses of assigned orders" on public.addresses
for select to authenticated using (
  (select public.admin_panel_role()) = 'seller' and public.is_address_of_manager_warehouse(id)
);
create policy "Sellers read assigned warehouses" on public.warehouses
for select to authenticated using (public.seller_at(id));
create policy "Sellers read assigned order alerts" on public.notifications
for select to authenticated using (type = 'order_created' and public.seller_at(warehouse_id));

create policy "Sellers read only assigned bank accounts" on public.bank_accounts
as restrictive for select to authenticated using (
  (select public.admin_panel_role()) is distinct from 'seller' or public.seller_at(warehouse_id)
);
create policy "Sellers cannot add bank accounts" on public.bank_accounts
as restrictive for insert to authenticated
with check ((select public.admin_panel_role()) is distinct from 'seller');
create policy "Sellers cannot change bank accounts" on public.bank_accounts
as restrictive for update to authenticated
using ((select public.admin_panel_role()) is distinct from 'seller');
create policy "Sellers cannot delete bank accounts" on public.bank_accounts
as restrictive for delete to authenticated
using ((select public.admin_panel_role()) is distinct from 'seller');

create function public.protect_seller_order_changes()
returns trigger language plpgsql set search_path = ''
as $$
declare
  allowed text[] := array['status', 'payment_status', 'updated_at', 'confirmed_at',
    'delivered_at', 'cancelled_at', 'cancellation_reason'];
begin
  if current_user = 'authenticated' and public.admin_panel_role() = 'seller'
     and (to_jsonb(new) - allowed) is distinct from (to_jsonb(old) - allowed) then
    raise exception 'Las vendedoras solo pueden cambiar el estado del pedido y del pago' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger protect_seller_order_changes before update on public.orders
for each row execute function public.protect_seller_order_changes();

create or replace function public.staff_session_allowed()
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1
    from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and r.name in ('admin', 'manager', 'seller')
      and (u.is_active is not true or not exists (
        select 1 from auth.sessions s
        where s.user_id = u.id and s.id = nullif(auth.jwt()->>'session_id', '')::uuid
      ))
  );
$$;

create or replace function public.clear_revoked_staff_sessions()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.roles where id in (old.role_id, new.role_id) and name in ('admin', 'manager', 'seller')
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

create or replace function public.revoke_staff_access(p_user_id uuid)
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
  where u.id = p_user_id and r.id = u.role_id and r.name in ('admin', 'manager', 'seller');
  if not found then
    raise exception 'No se encontró el miembro del equipo' using errcode = '22023';
  end if;
end;
$$;

create or replace function public.is_warehouse_manager(warehouse_uuid uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.staff_session_allowed() and public.admin_panel_role() is distinct from 'seller' and exists (
    select 1 from public.warehouse_users wu
    where wu.warehouse_id = warehouse_uuid and wu.user_id = auth.uid()
  );
$$;

create or replace function public.set_admin_web_push(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Inicia sesión para configurar los avisos';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('admin-web-push:' || p_endpoint, 0));
  if p_p256dh is null and p_auth is null then
    delete from public.admin_web_push_subscriptions
    where endpoint = p_endpoint and user_id = auth.uid();
    return;
  end if;
  if not exists (
    select 1 from public.users u join public.roles r on r.id = u.role_id
    where u.id = auth.uid() and u.is_active and r.name in ('admin', 'manager', 'seller') and public.staff_session_allowed()
  ) then
    raise exception 'Tu cuenta no puede recibir avisos de pedidos';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://(fcm[.]googleapis[.]com|web[.]push[.]apple[.]com)/[A-Za-z0-9_./:%~-]+$' then
    raise exception 'Este navegador no admite avisos de Llanero';
  end if;

  -- A changed account or keys gets a fresh ID so earlier jobs cannot follow the endpoint.
  delete from public.admin_web_push_subscriptions
  where endpoint = p_endpoint
    and (user_id, p256dh, auth_secret) is distinct from (auth.uid(), p_p256dh, p_auth);
  insert into public.admin_web_push_subscriptions (user_id, endpoint, p256dh, auth_secret)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth)
  on conflict (endpoint) do nothing;
end;
$$;

create or replace function public.enqueue_admin_order_push()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.admin_order_push_queue (notification_id, subscription_id)
  select new.id, s.id
  from public.admin_web_push_subscriptions s
  join public.users u on u.id = s.user_id
  join public.roles r on r.id = u.role_id
  where u.is_active and (r.name = 'admin' or (r.name in ('manager', 'seller') and exists (
    select 1 from public.warehouse_users wu
    where wu.user_id = s.user_id and wu.warehouse_id = new.warehouse_id
  )));
  return new;
exception when others then
  raise warning 'Web Push queue failed for notification % (SQLSTATE %)', new.id, sqlstate;
  return new;
end;
$$;

create or replace function public.claim_admin_order_push()
returns table (
  notification_id uuid, subscription_id uuid, attempts integer, endpoint text,
  p256dh text, auth_secret text, order_id uuid, title text, warehouse_name text
)
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.admin_order_push_queue q
  using public.notifications n
  where n.id = q.notification_id and (
    n.created_at < now() - interval '1 hour'
    or (q.attempts >= 5 and q.available_at <= now())
  );

  return query
  with available as (
    select q.notification_id, q.subscription_id
    from public.admin_order_push_queue q
    where q.available_at <= now() and q.attempts < 5
    order by q.available_at, q.notification_id, q.subscription_id
    limit 25
    for update skip locked
  ), claimed as (
    update public.admin_order_push_queue q
    set attempts = q.attempts + 1, available_at = now() + interval '2 minutes'
    from available a
    where q.notification_id = a.notification_id and q.subscription_id = a.subscription_id
    returning q.notification_id, q.subscription_id, q.attempts
  )
  select c.notification_id, c.subscription_id, c.attempts, s.endpoint, s.p256dh, s.auth_secret,
    case when u.is_active and (r.name = 'admin' or (r.name in ('manager', 'seller') and exists (
      select 1 from public.warehouse_users wu
      where wu.user_id = s.user_id and wu.warehouse_id = n.warehouse_id
    ))) then n.reference_id end,
    n.title::text, w.name::text
  from claimed c
  join public.admin_web_push_subscriptions s on s.id = c.subscription_id
  join public.notifications n on n.id = c.notification_id
  join public.users u on u.id = s.user_id
  left join public.roles r on r.id = u.role_id
  left join public.warehouses w on w.id = n.warehouse_id;
end;
$$;

commit;
