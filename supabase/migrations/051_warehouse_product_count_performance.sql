begin;

-- Evaluate the global admin permission once per query. Unchanged access for managers
-- and shoppers, with no repeated warehouse permission check for an administrator.
alter policy "Admins can view all warehouse products" on public.warehouse_products
  using ((select public.is_admin()));

alter policy "Managers can view assigned warehouse products" on public.warehouse_products
  using (not (select public.is_admin()) and public.is_warehouse_manager(warehouse_id));

commit;
