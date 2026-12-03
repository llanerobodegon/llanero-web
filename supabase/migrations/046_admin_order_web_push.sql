begin;

create table public.admin_web_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 2048),
  p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
  auth_secret text not null check (auth_secret ~ '^[A-Za-z0-9_-]{22}$'),
  created_at timestamptz not null default now()
);

create table public.admin_order_push_queue (
  notification_id uuid references public.notifications(id) on delete cascade,
  subscription_id uuid references public.admin_web_push_subscriptions(id) on delete cascade,
  available_at timestamptz not null default now(),
  attempts integer not null default 0,
  primary key (notification_id, subscription_id)
);

create index on public.admin_order_push_queue (available_at);
create index on public.admin_order_push_queue (subscription_id);

alter table public.admin_web_push_subscriptions enable row level security;
alter table public.admin_order_push_queue enable row level security;
revoke all on public.admin_web_push_subscriptions, public.admin_order_push_queue from public, anon, authenticated;
grant select, delete on public.admin_web_push_subscriptions to service_role;
grant select, update, delete on public.admin_order_push_queue to service_role;

create function public.set_admin_web_push(p_endpoint text, p_p256dh text, p_auth text)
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
    where u.id = auth.uid() and u.is_active and r.name in ('admin', 'manager')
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

create function public.enqueue_admin_order_push()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.admin_order_push_queue (notification_id, subscription_id)
  select new.id, s.id
  from public.admin_web_push_subscriptions s
  join public.users u on u.id = s.user_id
  join public.roles r on r.id = u.role_id
  where u.is_active and (r.name = 'admin' or (r.name = 'manager' and exists (
    select 1 from public.warehouse_users wu
    where wu.user_id = s.user_id and wu.warehouse_id = new.warehouse_id
  )));
  return new;
exception when others then
  raise warning 'Web Push queue failed for notification % (SQLSTATE %)', new.id, sqlstate;
  return new;
end;
$$;

create function public.has_admin_web_push(p_endpoint text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.admin_web_push_subscriptions
    where endpoint = p_endpoint and user_id = auth.uid()
  );
$$;

create trigger enqueue_admin_order_push
after insert on public.notifications
for each row when (new.type = 'order_created' and new.reference_id is not null)
execute function public.enqueue_admin_order_push();

create function public.claim_admin_order_push()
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
    n.title, w.name
  from claimed c
  join public.admin_web_push_subscriptions s on s.id = c.subscription_id
  join public.notifications n on n.id = c.notification_id
  join public.users u on u.id = s.user_id
  left join public.roles r on r.id = u.role_id
  left join public.warehouses w on w.id = n.warehouse_id;
end;
$$;

revoke all on function public.set_admin_web_push(text, text, text) from public, anon;
grant execute on function public.set_admin_web_push(text, text, text) to authenticated;
revoke all on function public.has_admin_web_push(text) from public, anon;
grant execute on function public.has_admin_web_push(text) to authenticated;
revoke all on function public.enqueue_admin_order_push(), public.claim_admin_order_push() from public, anon, authenticated;
grant execute on function public.claim_admin_order_push() to service_role;

commit;
