begin;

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
    case when u.is_active and (r.name = 'admin' or (r.name = 'manager' and exists (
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
