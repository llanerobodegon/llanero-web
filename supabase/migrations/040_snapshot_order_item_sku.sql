-- Conserva el SKU del catálogo en cada línea al crear el pedido.
alter table public.order_items add column product_sku text;

create function public.set_order_item_sku()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select nullif(btrim(p.sku), '') into new.product_sku
  from public.products p
  where p.id = new.product_id;
  return new;
end;
$$;

create trigger set_order_item_sku
before insert on public.order_items
for each row execute function public.set_order_item_sku();

-- Para pedidos anteriores, el único SKU disponible es el actual del catálogo.
update public.order_items oi
set product_sku = nullif(btrim(p.sku), '')
from public.products p
where p.id = oi.product_id
  and nullif(btrim(p.sku), '') is not null;
