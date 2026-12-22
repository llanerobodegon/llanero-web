begin;

-- Atención telefónica. No se concede acceso directo a las tablas ni a Storage.
create function public.seller_payment_lookup(p_search text)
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
      false as estimated, null::uuid as receipt_id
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
      case when r.quote_key is not null then r.id end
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

-- Para firmar un enlace solo se admite un vínculo directo, nunca una
-- coincidencia por fecha. Se comprueba de nuevo la asignación al abrirlo.
create function public.seller_pending_receipt_path(p_receipt uuid)
returns text language sql stable security definer set search_path='' as $$
  select r.name from public.pending_receipts_internal r
  join public.receipt_quotes_internal q on q.receipt=r.id and r.quote_key=q.id::text
  where r.id=p_receipt and public.admin_panel_role()='seller' and public.seller_at(q.warehouse_id)
    and r.name ~ '^[0-9a-f-]{36}/q-[0-9a-f-]{36}-[0-9]+-[a-z0-9]+[.](png|jpg|webp|heic)$'
$$;
revoke all on function public.seller_payment_lookup(text),public.seller_pending_receipt_path(uuid) from public,anon;
grant execute on function public.seller_payment_lookup(text),public.seller_pending_receipt_path(uuid) to authenticated;
commit;