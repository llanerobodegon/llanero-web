begin;

-- El aviso queda en la bandeja, incluso cuando el vínculo con el carrito es ambiguo.
create table public.payment_review_alerts (
  receipt_id uuid primary key, reported_by uuid not null, reported_at timestamptz not null default now()
);
alter table public.payment_review_alerts enable row level security;
revoke all on public.payment_review_alerts from public,anon,authenticated;

-- Conservar el alcance de 071. Solo se recuperan vínculos directos o una
-- única reserva vigente en el momento de la carga, sin cruce entre tiendas.
create view public.seller_review_scope_internal as
select r.id receipt_id,q.id quote_id,q.warehouse_id,
  (r.quote_key is not null or (
    r.created_at<=q.expires_at and not exists (
      select 1 from public.checkout_payment_quotes x where x.user_id=r.customer
        and x.id<>q.id and r.created_at between x.expires_at-interval '45 minutes' and x.expires_at+interval '2 hours'
    ))) and (q.delivery_type='pickup' or q.delivery_address_id is not null)
    and r.name ~ '^[0-9a-f-]{36}/(q-[0-9a-f-]{36}-)?[0-9]+-[a-z0-9]+[.](jpg|png|webp|heic)$' as eligible
from public.pending_receipts_internal r join public.receipt_quotes_internal q on q.receipt=r.id
where public.admin_panel_role()='seller' and public.seller_at(q.warehouse_id)
  and not exists (select 1 from public.checkout_payment_quotes x
    where r.quote_key is null and x.user_id=r.customer and x.warehouse_id<>q.warehouse_id
      and r.created_at between x.expires_at-interval '45 minutes' and x.expires_at+interval '2 hours');
revoke all on public.seller_review_scope_internal from public,anon,authenticated;

create function public.alert_payment_review(p_receipt uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from public.seller_review_scope_internal where receipt_id=p_receipt) then
    raise exception 'Caso no disponible en tu sucursal.';
  end if;
  insert into public.payment_review_alerts(receipt_id,reported_by) values(p_receipt,auth.uid())
    on conflict do nothing;
  return true;
end $$;

create or replace function public.seller_pending_receipt_path(p_receipt uuid)
returns text language sql stable security definer set search_path='' as $$
  select r.name from public.pending_receipts_internal r
  join public.seller_review_scope_internal s on s.receipt_id=r.id and s.eligible
  where r.id=p_receipt
$$;

create or replace function public.seller_payment_lookup(p_search text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  term text := upper(regexp_replace(trim(p_search),'[ ()+-]','','g'));
  by_phone boolean;
begin
  if public.admin_panel_role() is distinct from 'seller' then
    raise exception 'Consulta reservada a vendedores.';
  end if;
  if term ~ '^584[0-9]{9}$' then term := '0'||substr(term,3); end if;
  by_phone := term ~ '^04[0-9]{9}$';
  if term is null or (not by_phone and term !~ '^[A-Z0-9]{4,10}$') then
    raise exception 'Escribe el teléfono completo o de 4 a 10 caracteres de la referencia.';
  end if;
  return (with matches as (
    select o.created_at as at_time, w.name as store, o.id as order_id, o.order_number,
      o.payment_status, o.status, o.total_usd as usd, o.total_bs as bs,
      right(o.payment_reference,4) as suffix, right(u.phone,4) as phone_end,
      false as estimated, null::uuid as receipt_id, null::uuid as case_id, false as alerted
    from public.orders o join public.users u on u.id=o.user_id
    join public.warehouses w on w.id=o.warehouse_id
    where public.seller_at(o.warehouse_id)
      and case when by_phone then concat(u.phone_code,u.phone)=term
        else right(upper(o.payment_reference),least(length(term),length(o.payment_reference)))=
             right(term,least(length(term),length(o.payment_reference))) and length(o.payment_reference)>=4 end
    union all
    select r.created_at, w.name, null::uuid,null,null,null,
      case when min(q.total_usd)=max(q.total_usd) then min(q.total_usd) end,
      case when min(q.total_usd*q.exchange_rate)=max(q.total_usd*q.exchange_rate)
        then round(min(q.total_usd*q.exchange_rate),2) end,
      right(r.reported_reference,4),right(u.phone,4), r.quote_key is null,
      case when exists(select 1 from public.seller_review_scope_internal s where s.receipt_id=r.id and s.eligible) then r.id end,
      r.id, exists(select 1 from public.payment_review_alerts a where a.receipt_id=r.id)
    from public.pending_receipts_internal r
    join public.users u on r.customer=u.id
    join public.receipt_quotes_internal q on q.receipt=r.id
    join public.warehouses w on w.id=q.warehouse_id
    where public.seller_at(q.warehouse_id)
      and case when by_phone then concat(u.phone_code,u.phone)=term
        else right(upper(r.reported_reference),least(length(term),length(r.reported_reference)))=
             right(term,least(length(term),length(r.reported_reference))) end
      -- Una coincidencia horaria entre tiendas distintas no identifica la sucursal.
      and not exists (select 1 from public.checkout_payment_quotes other
        where r.quote_key is null and other.user_id=r.customer and other.warehouse_id<>q.warehouse_id
          and r.created_at between other.expires_at-interval '45 minutes' and other.expires_at+interval '2 hours')
    group by r.id,r.created_at,w.name,r.reported_reference,u.phone,r.quote_key
  )
  select coalesce(jsonb_agg(to_jsonb(m) order by m.at_time desc),'[]'::jsonb)
    from (select * from matches order by at_time desc limit 20) m);
end $$;

create function public.payment_review_data_internal(p_case uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if p_case is null then
    if public.admin_panel_role() is distinct from 'admin' then raise exception 'Acceso denegado'; end if;
  elsif not exists(select 1 from public.seller_review_scope_internal where receipt_id=p_case and eligible) then
    raise exception 'Solicita la revisión a administración.';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'proof',case when p_case is null then r.proof else '' end, 'alerted',alert.receipt_id is not null,'created',r.created_at,'legacy',r.quote_key is null,
    'customer',case when p_case is not null then 'Cliente de la sucursal' else coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email) end,
    'phone',case when p_case is null then concat(u.phone_code,u.phone) else '••• '||right(u.phone,4) end,'reference',r.reported_reference,
    'needsName',coalesce(trim(u.first_name),'')='',
    'needsPhone',concat(u.phone_code,u.phone) !~ '^[0-9]{11}$',
    'addresses',(select jsonb_agg(jsonb_build_object('id',a.id,'label',concat_ws(', ',a.address_line_1,a.address_line_2,a.city)))
      from public.addresses a where a.user_id=r.customer and (p_case is null or exists(select 1 from public.receipt_quotes_internal aq where aq.receipt=p_case and aq.delivery_address_id=a.id))),
    'quotes',(select jsonb_agg(jsonb_build_object(
      'id',q.id,'store',w.name,'time',q.expires_at-interval '45 minutes',
      'usd',q.total_usd,'bs',round(q.total_usd*q.exchange_rate,2),
      'delivery',q.delivery_type='delivery','address',q.delivery_address_id,
      'items',(select string_agg((i.value->>'quantity')||' × '||p.name,', ' order by p.name)
        from jsonb_each(q.prices) i join public.products p on p.id::text=i.key),
      'accounts',(select jsonb_agg(jsonb_build_object('id',b.id,'label',
          concat_ws(' ',b.bank,b.type,right(b.account_number,4),b.pago_movil_phone),
          'scope',b.scope,'type',b.type,'mobile',b.pago_movil_phone is not null))
        from public.bank_accounts b where b.warehouse_id=q.warehouse_id and b.is_active)
      ) order by q.expires_at desc) from public.receipt_quotes_internal q
      join public.warehouses w on w.id=q.warehouse_id where q.receipt=r.id)
    ) order by alert.reported_at desc nulls last,r.created_at desc),'[]'::jsonb)
    from public.pending_receipts_internal r join public.users u on u.id=r.customer left join public.payment_review_alerts alert on alert.receipt_id=r.id where p_case is null or r.id=p_case);
end $$;

revoke all on function public.payment_review_data_internal(uuid) from public,anon,authenticated;
create or replace function public.pending_payment_reviews() returns jsonb
language sql security definer set search_path='' as $$
  select public.payment_review_data_internal(null)
$$;
create function public.seller_review_details(p_receipt uuid) returns jsonb
language sql security definer set search_path='' as $$
  select public.payment_review_data_internal(p_receipt)->0 where p_receipt is not null
$$;
revoke all on function public.seller_review_details(uuid),public.alert_payment_review(uuid) from public,anon;
grant execute on function public.seller_review_details(uuid),public.alert_payment_review(uuid) to authenticated;

create or replace function public.resolve_payment_review(p_receipt uuid, p_quote uuid, p_address uuid,
  p_account uuid, p_method text, p_bank text, p_reference text, p_reason text, p_name text default null, p_phone text default null)
returns text language plpgsql security definer set search_path='' as $$
declare
  receipt public.pending_receipts_internal%rowtype;
  q public.checkout_payment_quotes%rowtype;
  sale public.orders%rowtype;
  subtotal numeric;
  fee numeric;
  count_items integer;
begin
  if public.admin_panel_role()='seller' then
    if p_quote is null or p_name is not null or p_phone is not null or not exists (
      select 1 from public.seller_review_scope_internal s
      where s.receipt_id=p_receipt and s.quote_id=p_quote and s.eligible
    ) then raise exception 'Solo puedes recuperar pedidos identificados de tu sucursal.'; end if;
  elsif public.admin_panel_role() is distinct from 'admin' then raise exception 'Acceso denegado'; end if;
  if coalesce(length(trim(p_reason)),0) not between 4 and 300 then raise exception 'Indica el motivo.'; end if;
  select * into receipt from public.pending_receipts_internal where id=p_receipt;
  if not found then raise exception 'Este caso cambió o ya fue resuelto. Actualiza la lista.'; end if;
  if public.admin_panel_role()='seller' and receipt.reported_reference is not null
      and upper(p_reference) is distinct from upper(receipt.reported_reference) then
    raise exception 'La referencia no coincide. Avisa a administración.';
  end if;
  if p_quote is not null then
    select * into q from public.checkout_payment_quotes where id=p_quote and order_id is null
      and user_id=receipt.customer for update;
    if not found or not exists (select 1 from public.receipt_quotes_internal
      where id=p_quote and receipt_quotes_internal.receipt=p_receipt) then
      raise exception 'La cotización cambió o ya tiene pedido.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(q.user_id::text,0));
    if not exists (select 1 from public.users where id=q.user_id and is_active)
      or not exists (select 1 from public.warehouses where id=q.warehouse_id and is_active) then
      raise exception 'Cliente o tienda inactivos.';
    end if;
    if q.delivery_type='delivery' then
      perform 1 from public.addresses a where a.id=p_address and a.user_id=q.user_id
        and (q.delivery_address_id is null or (a.id=q.delivery_address_id
          and a.delivery_latitude is not distinct from q.delivery_latitude
          and a.delivery_longitude is not distinct from q.delivery_longitude)) for share;
      if not found then raise exception 'Verifica la dirección de entrega con el cliente.'; end if;
    elsif p_address is not null then raise exception 'El retiro no lleva dirección.'; end if;
    perform 1 from public.bank_accounts b where b.id=p_account and b.warehouse_id=q.warehouse_id
      and b.is_active and ((p_method='pago_movil' and b.scope='nacional' and b.pago_movil_phone is not null)
        or (p_method='transferencia' and b.scope='nacional')
        or (p_method in ('zelle','banesco_panama') and b.type=p_method)) for share;
    if not found or coalesce(p_reference,'') !~ '^[a-zA-Z0-9]{4,10}$'
      or (p_method in ('pago_movil','transferencia') and
          (p_reference !~ '^[0-9]+$' or nullif(trim(p_bank),'') is null)) then
      raise exception 'Revisa la cuenta, el banco y la referencia.';
    end if;
    if exists (select 1 from public.orders o where o.user_id=q.user_id
        and o.created_at >= receipt.created_at-interval '24 hours'
        and (o.total_usd=q.total_usd or right(o.payment_reference,4)=right(p_reference,4))
        and o.status<>'cancelled') then
      raise exception 'Posible pedido duplicado. Revisa los pedidos del cliente.';
    end if;
    fee:=q.delivery_fee+coalesce(q.return_fee,0);
    select sum(round((value->>'price')::numeric*(value->>'quantity')::integer,2)),count(*)
      into subtotal,count_items from jsonb_each(q.prices);
    if count_items=0 or subtotal+fee is distinct from q.total_usd then raise exception 'Monto inconsistente.'; end if;
    -- Solo completar campos ausentes con datos que confirmó el cliente.
    if nullif(trim(p_name),'') is not null then
      update public.users set first_name=trim(p_name)
      where id=q.user_id and coalesce(trim(first_name),'')='';
    end if;
    if p_phone ~ '^[0-9]{11}$' then
      update public.users set phone_code=left(p_phone,4),phone=right(p_phone,7)
      where id=q.user_id and concat(phone_code,phone) !~ '^[0-9]{11}$';
    end if;
    insert into public.orders(user_id,warehouse_id,address_id,delivery_type,status,payment_status,
      payment_method_type,payment_bank,payment_reference,payment_proof_url,bank_account_id,
      subtotal_usd,subtotal_bs,delivery_fee_usd,delivery_fee_bs,return_delivery_fee_usd,
      total_usd,total_bs,exchange_rate,admin_notes)
    values(q.user_id,q.warehouse_id,p_address,q.delivery_type,'pending','pending',
      p_method,nullif(trim(p_bank),''),p_reference,receipt.proof,p_account,
      subtotal,round(subtotal*q.exchange_rate,2),fee,round(fee*q.exchange_rate,2),coalesce(q.return_fee,0),
      q.total_usd,round(q.total_usd*q.exchange_rate,2),q.exchange_rate,case when public.admin_panel_role()='seller' then 'Recuperado por ventas. ' else 'Recuperado por administración. ' end||trim(p_reason))
    returning * into sale;
    insert into public.order_items(order_id,product_id,product_name,product_image_url,requires_box_return,
      quantity,unit_price_usd,unit_price_bs,total_usd,total_bs)
    select sale.id,p.id,p.name,p.image_urls[1],q.delivery_type='delivery' and coalesce(p.requires_box_return,false),
      i.quantity,i.price,round(i.price*q.exchange_rate,2),round(i.quantity*i.price,2),round(i.quantity*i.price*q.exchange_rate,2)
    from (select key::uuid product_id,(value->>'quantity')::integer quantity,(value->>'price')::numeric price
          from jsonb_each(q.prices)) i
    join public.products p on p.id=i.product_id and p.is_active
    join public.warehouse_products wp on wp.product_id=p.id and wp.warehouse_id=q.warehouse_id and wp.is_available
    for share of p,wp;
    if (select count(*) from public.order_items where order_id=sale.id)<>count_items then
      raise exception 'Hay productos no disponibles. No se creó el pedido.';
    end if;
    update public.checkout_payment_quotes set order_id=sale.id where id=q.id;
  end if;
  insert into public.payment_review_log(customer,fingerprint,receipt_id,reviewed_by,reason,order_id)
  values(receipt.customer,receipt.fingerprint,p_receipt,auth.uid(),trim(p_reason),sale.id);
  return coalesce(sale.order_number,'Archivado');
end $$;

-- El flujo de pedidos ordinarios conserva sus permisos existentes.
create function public.guard_recovered_payment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if public.admin_panel_role()='seller' and exists (
    select 1 from public.payment_review_log l where l.order_id=old.id
  ) and (new.payment_status is distinct from old.payment_status or
    (old.payment_status<>'verified' and new.status is distinct from old.status and new.status<>'cancelled')) then
    raise exception 'El pago recuperado requiere verificación de administración.';
  end if;
  return new;
end $$;
revoke all on function public.guard_recovered_payment() from public,anon,authenticated;
create trigger guard_recovered_payment before update on public.orders
  for each row execute function public.guard_recovered_payment();
commit;
