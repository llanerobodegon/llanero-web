begin;

alter table public.products
  add column requires_box_return boolean not null default false;

alter table public.warehouses
  add column return_delivery_fee numeric(10, 2) not null default 0
  check (return_delivery_fee >= 0 and return_delivery_fee <> 'NaN'::numeric);

alter table public.orders
  add column return_delivery_fee_usd numeric(10, 2) not null default 0;

alter table public.order_items
  add column requires_box_return boolean not null default false;

-- delivery_fee_usd conserva el costo completo de la entrega para los clientes existentes.
-- NULL representa un pedido sin cajas por devolver. Cero representa un retorno sin recargo.
create or replace function public.create_order_with_box_return(
  p_warehouse_id uuid,
  p_delivery_type text,
  p_address_id uuid,
  p_payment_method_type text,
  p_bank_account_id uuid,
  p_payment_bank text,
  p_payment_reference text,
  p_exchange_rate numeric,
  p_items jsonb,
  p_expected_return_fee numeric,
  p_customer_notes text default null,
  p_payment_proof_url text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_warehouse warehouses%rowtype;
  v_bank bank_accounts%rowtype;
  v_item jsonb;
  v_product products%rowtype;
  v_quantity int;
  v_unit_price numeric(10, 2);
  v_subtotal numeric(10, 2) := 0;
  v_delivery_fee numeric(10, 2) := 0;
  v_return_fee numeric(10, 2);
  v_return_products uuid[] := '{}';
  v_total numeric(10, 2);
  v_order_id uuid;
  v_seen uuid[] := '{}';
begin
  if v_user_id is null then
    raise exception 'Tu sesión expiró; vuelve a iniciar sesión' using errcode = '28000';
  end if;

  -- Tienda: activa y abierta.
  select * into v_warehouse from warehouses where id = p_warehouse_id and is_active for share;
  if not found then
    raise exception 'La tienda no está disponible' using errcode = 'P0001';
  end if;
  if not coalesce(v_warehouse.is_open, true) then
    raise exception '% está cerrada; podrás pedir cuando abra', v_warehouse.name using errcode = 'P0001';
  end if;

  -- Entrega: delivery necesita una dirección del propio cliente.
  if p_delivery_type is null or p_delivery_type not in ('pickup', 'delivery') then
    raise exception 'Tipo de entrega no válido' using errcode = 'P0001';
  end if;
  if p_delivery_type = 'delivery' then
    if p_address_id is null or not exists (
      select 1 from addresses where id = p_address_id and user_id = v_user_id
    ) then
      raise exception 'Elige una dirección de entrega válida' using errcode = 'P0001';
    end if;
    v_delivery_fee := coalesce(v_warehouse.delivery_fee, 0);
  end if;

  -- Pago: la cuenta debe ser de esta tienda, estar activa y aceptar el método.
  select * into v_bank from bank_accounts
    where id = p_bank_account_id and warehouse_id = p_warehouse_id and is_active;
  if not found then
    raise exception 'La cuenta de pago no es válida para esta tienda' using errcode = 'P0001';
  end if;
  if not (
    (p_payment_method_type = 'pago_movil' and v_bank.scope = 'nacional' and v_bank.pago_movil_phone is not null)
    or (p_payment_method_type = 'transferencia' and v_bank.scope = 'nacional')
    or (p_payment_method_type in ('zelle', 'banesco_panama') and v_bank.type = p_payment_method_type)
  ) then
    raise exception 'El método de pago no coincide con la cuenta' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_payment_reference), '') = '' or length(trim(p_payment_reference)) > 10 then
    raise exception 'La referencia del pago debe tener entre 1 y 10 caracteres' using errcode = 'P0001';
  end if;
  if p_exchange_rate is null or p_exchange_rate <= 0 then
    raise exception 'La tasa del día no es válida' using errcode = 'P0001';
  end if;

  -- Productos: al menos uno, cantidades válidas, sin repetir.
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Tu carrito está vacío' using errcode = 'P0001';
  end if;

  -- Primero se valida todo y se calcula el subtotal (nada se inserta si un producto falla).
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_quantity := (v_item ->> 'quantity')::int;
    if v_quantity is null or v_quantity < 1 or v_quantity > 99 then
      raise exception 'Cantidad no válida' using errcode = 'P0001';
    end if;
    if (v_item ->> 'product_id')::uuid = any (v_seen) then
      raise exception 'Hay productos repetidos en el pedido' using errcode = 'P0001';
    end if;
    v_seen := v_seen || (v_item ->> 'product_id')::uuid;

    select p.* into v_product from products p
      join warehouse_products wp on wp.product_id = p.id
      where p.id = (v_item ->> 'product_id')::uuid
        and p.is_active
        and wp.warehouse_id = p_warehouse_id
        and wp.is_available
      for share of p, wp;
    if not found then
      raise exception 'Un producto de tu carrito ya no está disponible en esta tienda' using errcode = 'P0001';
    end if;

    if p_delivery_type = 'delivery' and v_product.requires_box_return then
      v_return_products := array_append(v_return_products, v_product.id);
    end if;

    v_unit_price := case
      when coalesce(v_product.is_on_discount, false) and v_product.discount_price is not null
        then v_product.discount_price
      else v_product.price
    end;
    v_subtotal := v_subtotal + round(v_unit_price * v_quantity, 2);
  end loop;

  if cardinality(v_return_products) > 0 then
    v_return_fee := v_warehouse.return_delivery_fee;
  end if;
  if v_return_fee is distinct from p_expected_return_fee then
    if p_expected_return_fee is null and v_return_fee is not null then
      raise exception 'Este pedido requiere devolver cajas. Actualiza la app si no ves el aviso y vuelve al resumen antes de pagar.' using errcode = 'P0001';
    end if;
    raise exception 'Cambió el recargo por retorno de caja. Vuelve al resumen del pedido y revisa el total.' using errcode = 'P0001';
  end if;
  v_delivery_fee := v_delivery_fee + coalesce(v_return_fee, 0);
  v_total := v_subtotal + v_delivery_fee;

  insert into orders (
    user_id, warehouse_id, address_id, delivery_type,
    status, payment_status,
    payment_method_type, payment_bank, payment_reference, payment_proof_url, bank_account_id,
    subtotal_usd, subtotal_bs, delivery_fee_usd, delivery_fee_bs, return_delivery_fee_usd, total_usd, total_bs,
    exchange_rate, customer_notes
  ) values (
    v_user_id, p_warehouse_id,
    case when p_delivery_type = 'delivery' then p_address_id end,
    p_delivery_type,
    'pending', 'pending',
    p_payment_method_type, nullif(trim(p_payment_bank), ''), trim(p_payment_reference),
    nullif(trim(p_payment_proof_url), ''), p_bank_account_id,
    v_subtotal, round(v_subtotal * p_exchange_rate, 2),
    v_delivery_fee, round(v_delivery_fee * p_exchange_rate, 2), coalesce(v_return_fee, 0),
    v_total, round(v_total * p_exchange_rate, 2),
    p_exchange_rate, nullif(trim(p_customer_notes), '')
  )
  returning id into v_order_id;

  -- Líneas con la "foto" del producto al momento de comprar.
  insert into order_items (
    order_id, product_id, product_name, product_image_url, requires_box_return,
    quantity, unit_price_usd, unit_price_bs, total_usd, total_bs
  )
  select
    v_order_id, p.id, p.name, p.image_urls[1], p.id = any(v_return_products),
    i.quantity, i.unit_price,
    round(i.unit_price * p_exchange_rate, 2),
    round(i.unit_price * i.quantity, 2),
    round(i.unit_price * i.quantity * p_exchange_rate, 2)
  from (
    select
      (e ->> 'product_id')::uuid as product_id,
      (e ->> 'quantity')::int as quantity,
      case
        when coalesce(pr.is_on_discount, false) and pr.discount_price is not null then pr.discount_price
        else pr.price
      end as unit_price
    from jsonb_array_elements(p_items) e
    join products pr on pr.id = (e ->> 'product_id')::uuid
  ) i
  join products p on p.id = i.product_id;

  return v_order_id;
end;
$$;

revoke all on function public.create_order_with_box_return(uuid, text, uuid, text, uuid, text, text, numeric, jsonb, numeric, text, text) from public, anon;
grant execute on function public.create_order_with_box_return(uuid, text, uuid, text, uuid, text, text, numeric, jsonb, numeric, text, text) to authenticated;

-- Una app anterior puede seguir creando pedidos comunes y de retiro.
create or replace function public.create_order(
  p_warehouse_id uuid,
  p_delivery_type text,
  p_address_id uuid,
  p_payment_method_type text,
  p_bank_account_id uuid,
  p_payment_bank text,
  p_payment_reference text,
  p_exchange_rate numeric,
  p_items jsonb,
  p_customer_notes text default null,
  p_payment_proof_url text default null
)
returns uuid
language sql
security invoker
set search_path = ''
as $$
  select public.create_order_with_box_return(
    p_warehouse_id, p_delivery_type, p_address_id, p_payment_method_type,
    p_bank_account_id, p_payment_bank, p_payment_reference, p_exchange_rate, p_items,
    null, p_customer_notes, p_payment_proof_url
  );
$$;

create or replace function public.get_delivery_order(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user_id uuid := assert_active_delivery();
  v_order orders%rowtype;
  v_contact_hidden boolean;
begin
  select * into v_order
  from orders o
  where o.id = p_order_id
    and o.delivery_person_id = v_user_id
    and o.delivery_type = 'delivery';

  if not found then
    return null;
  end if;

  -- Pasadas 24 horas de la entrega ya no se muestran el teléfono ni la dirección del cliente.
  v_contact_hidden := v_order.status = 'completed'
    and v_order.delivered_at is not null
    and v_order.delivered_at < now() - interval '24 hours';

  return jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'created_at', v_order.created_at,
    'confirmed_at', v_order.confirmed_at,
    'delivered_at', v_order.delivered_at,
    'customer_notes', v_order.customer_notes,
    'attempts_left', greatest(0, 5 - v_order.delivery_code_attempts),
    'contact_hidden', v_contact_hidden,
    'warehouse', (
      select jsonb_build_object('name', w.name, 'address', w.address, 'phone', w.phone)
      from warehouses w
      where w.id = v_order.warehouse_id
    ),
    'customer', (
      select jsonb_build_object(
        'first_name', c.first_name,
        'last_name', c.last_name,
        'phone_code', case when v_contact_hidden then null else c.phone_code end,
        'phone', case when v_contact_hidden then null else c.phone end
      )
      from users c
      where c.id = v_order.user_id
    ),
    'address', case
      when v_contact_hidden then null
      else (
        select jsonb_build_object(
          'label', a.label,
          'address_line_1', a.address_line_1,
          'address_line_2', a.address_line_2,
          'city', a.city
        )
        from addresses a
        where a.id = v_order.address_id
      )
    end,
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', oi.id,
          'product_name', oi.product_name,
          'product_image_url', oi.product_image_url,
          'quantity', oi.quantity,
          'requires_box_return', oi.requires_box_return
        )
        order by oi.product_name, oi.id
      )
      from order_items oi
      where oi.order_id = v_order.id
    ), '[]'::jsonb)
  );
end;
$$;

commit;
