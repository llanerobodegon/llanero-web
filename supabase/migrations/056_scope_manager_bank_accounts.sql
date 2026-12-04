create policy "Managers read only assigned bank accounts"
on public.bank_accounts
as restrictive for select to authenticated
using (
  not (select public.is_manager())
  or public.is_warehouse_manager(warehouse_id)
);
