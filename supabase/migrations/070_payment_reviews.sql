begin;

-- La reserva antigua no recibe dirección. La nueva la completa en un UPDATE
-- dentro de la misma transacción. Validar el resultado final antes de cobrar.
create function public.check_payment_reservation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.users u where u.id=new.user_id
      and u.is_active and u.first_name ~ '[^[:space:]]'
      and u.phone_code ~ '^[0-9]{4}$' and u.phone ~ '^[0-9]{7}$') then
    raise exception 'Completa tu nombre y teléfono en Datos personales antes de pagar.';
  end if;
  if new.delivery_type='delivery' and exists (
    select 1 from public.checkout_payment_quotes q join public.warehouse_delivery_zones z
      on z.warehouse_id=q.warehouse_id
    where q.id=new.id and q.delivery_address_id is null and z.checkout_enabled and z.preferred_mode='zones'
  ) then
    raise exception 'Actualiza la app y confirma tu dirección antes de pagar. No transfieras todavía.';
  end if;
  return null;
end $$;
create constraint trigger validate_payment_reservation after insert on public.checkout_payment_quotes
deferrable initially deferred for each row execute function public.check_payment_reservation();

-- Conservar los carritos con comprobantes al vencer la reserva (limpieza de 060).
-- El plazo para pagar no se amplía.
create function public.keep_receipt_quote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.order_id is null and old.expires_at < now() and pg_trigger_depth()=1 and exists (
    select 1 from storage.objects s where s.bucket_id='payment-receipts'
    and split_part(s.name,'/',1)=old.user_id::text
    and (split_part(s.name,'/',2) like 'q-'||old.id::text||'-%'
      or (split_part(s.name,'/',2) not like 'q-%' and s.created_at between
          old.expires_at-interval '45 minutes' and old.expires_at+interval '2 hours'))
  ) then return null; end if;
  return old;
end $$;
create trigger keep_receipt_quote before delete on public.checkout_payment_quotes
for each row execute function public.keep_receipt_quote();

-- Solo los administradores pueden consultar casos de distintas sucursales.
create table public.payment_review_log (
  customer uuid not null, fingerprint text not null, receipt_id uuid not null,
  reviewed_by uuid not null, reviewed_at timestamptz not null default now(),
  reason text not null, order_id uuid, primary key(customer,fingerprint)
);
alter table public.payment_review_log enable row level security;
revoke all on public.payment_review_log from public,anon,authenticated;

create view public.review_receipts_internal as
select s.id, s.name, s.created_at, u.id customer,
  case when (to_jsonb(s)->'user_metadata'->>'reference') ~ '^[A-Za-z0-9]{4,10}$'
    then to_jsonb(s)->'user_metadata'->>'reference' end reported_reference,
  coalesce(nullif(s.metadata->>'eTag',''),s.id::text) fingerprint,
  'payment-receipts/'||s.name proof,
  case when split_part(s.name,'/',2) like 'q-%' then substr(split_part(s.name,'/',2),3,36) end quote_key
from storage.objects s join public.users u on u.id::text=split_part(s.name,'/',1)
where s.bucket_id='payment-receipts' and s.metadata->>'mimetype' like 'image/%'
  and s.metadata->>'size' ~ '^[1-9][0-9]*$';
revoke all on public.review_receipts_internal from public,anon,authenticated;

-- La app y el administrador compiten por la misma clave. Un fallo en las
-- líneas revierte también esta marca, sin dejar una venta a medias.
create table public.order_receipt_claims (
  customer uuid not null, fingerprint text not null, order_id uuid not null
    references public.orders(id) on delete cascade, primary key(customer,fingerprint)
);
alter table public.order_receipt_claims enable row level security;
revoke all on public.order_receipt_claims from public,anon,authenticated;
insert into public.order_receipt_claims
select r.customer,r.fingerprint,o.id from public.review_receipts_internal r
join public.orders o on o.payment_proof_url=r.proof and o.user_id=r.customer
on conflict do nothing;

create function public.claim_payment_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.order_receipt_claims
    select r.customer,r.fingerprint,new.id from public.review_receipts_internal r
    where r.customer=new.user_id and r.proof=new.payment_proof_url;
  return new;
exception when unique_violation then
  raise exception 'Este comprobante ya tiene un pedido. Revisa Mis pedidos antes de volver a pagar.';
end $$;
create trigger claim_payment_receipt after insert on public.orders
for each row execute function public.claim_payment_receipt();

create view public.pending_receipts_internal as
select distinct on (r.customer,r.fingerprint) r.*
from public.review_receipts_internal r
where r.created_at < now()-interval '90 seconds'
  and not exists (select 1 from public.order_receipt_claims c
    where c.customer=r.customer and c.fingerprint=r.fingerprint)
  and not exists (select 1 from public.payment_review_log l
    where l.customer=r.customer and l.fingerprint=r.fingerprint)
order by r.customer,r.fingerprint,r.created_at desc,r.id;
revoke all on public.pending_receipts_internal from public,anon,authenticated;

create view public.receipt_quotes_internal as
select r.id receipt,q.* from public.pending_receipts_internal r
join public.checkout_payment_quotes q on q.user_id=r.customer and q.order_id is null
  and (q.id::text=r.quote_key or (r.quote_key is null and r.created_at between
    q.expires_at-interval '45 minutes' and q.expires_at+interval '2 hours'));
revoke all on public.receipt_quotes_internal from public,anon,authenticated;

create function public.pending_payment_reviews() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if public.admin_panel_role() is distinct from 'admin' then raise exception 'Acceso denegado'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'proof',r.proof,'created',r.created_at,'legacy',r.quote_key is null,
    'customer',coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email),
    'phone',concat(u.phone_code,u.phone),'reference',r.reported_reference,
    'needsName',coalesce(trim(u.first_name),'')='',
    'needsPhone',concat(u.phone_code,u.phone) !~ '^[0-9]{11}$',
    'addresses',(select jsonb_agg(jsonb_build_object('id',a.id,'label',concat_ws(', ',a.address_line_1,a.address_line_2,a.city)))
      from public.addresses a where a.user_id=r.customer),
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
    ) order by r.created_at desc),'[]'::jsonb)
    from public.pending_receipts_internal r join public.users u on u.id=r.customer);
end $$;

create function public.resolve_payment_review(p_receipt uuid, p_quote uuid, p_address uuid,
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
  if public.admin_panel_role() is distinct from 'admin' then raise exception 'Acceso denegado'; end if;
  if coalesce(length(trim(p_reason)),0) not between 4 and 300 then raise exception 'Indica el motivo.'; end if;
  select * into receipt from public.pending_receipts_internal where id=p_receipt;
  if not found then raise exception 'Este caso cambió o ya fue resuelto. Actualiza la lista.'; end if;
  if p_quote is not null then
    select * into q from public.checkout_payment_quotes where id=p_quote and order_id is null
      and user_id=receipt.customer for update;
    if not found or not exists (select 1 from public.receipt_quotes_internal
      where id=p_quote and receipt_quotes_internal.receipt=p_receipt) then
      raise exception 'La cotización cambió o ya tiene pedido.';
    end if;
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
      q.total_usd,round(q.total_usd*q.exchange_rate,2),q.exchange_rate,'Recuperado por administración. '||trim(p_reason))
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

revoke all on function public.check_payment_reservation(),public.keep_receipt_quote(),
  public.claim_payment_receipt(),public.pending_payment_reviews(),
  public.resolve_payment_review(uuid,uuid,uuid,uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.pending_payment_reviews(),
  public.resolve_payment_review(uuid,uuid,uuid,uuid,text,text,text,text,text,text) to authenticated;
commit;