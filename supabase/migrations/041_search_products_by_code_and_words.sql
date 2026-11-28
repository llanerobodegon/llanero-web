-- Keep the RPC signature used by the installed mobile app.
create or replace function public.search_products(
  p_warehouse_id uuid,
  p_query text default null,
  p_subcategory_id uuid default null,
  p_limit int default 100
)
returns setof public.products
language sql
stable
security invoker
set search_path = public, extensions
as $$
  with search_input as (
    select lower(regexp_replace(coalesce(p_query, ''), '(^[[:space:]]+|[[:space:]]+$)', '', 'g')) as code
  ),
  search_terms as (
    select code,
      regexp_split_to_array(
        nullif(trim(regexp_replace(extensions.unaccent(code), '[^[:alnum:]]+', ' ', 'g')), ''),
        ' +'
      ) as words
    from search_input
  )
  select p.*
  from products p
  join warehouse_products wp
    on wp.product_id = p.id and wp.warehouse_id = p_warehouse_id and wp.is_available
  cross join search_terms q
  cross join lateral (
    select lower(trim(p.sku)) as sku,
      lower(trim(p.barcode)) as barcode,
      regexp_replace(extensions.unaccent(lower(p.name)), '[^[:alnum:]]+', ' ', 'g') as name
  ) normalized
  where p.is_active
    and (p_subcategory_id is null or p.subcategory_id = p_subcategory_id)
    and (
      q.code = ''
      or strpos(normalized.sku, q.code) > 0
      or strpos(normalized.barcode, q.code) > 0
      or (
        cardinality(q.words) > 0
        and not exists (
          select 1
          from unnest(q.words) as word(term)
          where strpos(normalized.name, word.term) = 0
        )
      )
    )
  order by case when q.code <> '' and q.code in (normalized.sku, normalized.barcode) then 0 else 1 end,
    p.name, p.id
  limit greatest(1, least(coalesce(p_limit, 100), 200));
$$;

revoke all on function public.search_products(uuid, text, uuid, int) from public, anon;
grant execute on function public.search_products(uuid, text, uuid, int) to authenticated;
