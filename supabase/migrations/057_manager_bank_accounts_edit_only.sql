begin;

create policy "Only admins can add bank accounts"
on public.bank_accounts
as restrictive for insert to authenticated
with check ((select public.is_admin()));

create policy "Only admins can delete bank accounts"
on public.bank_accounts
as restrictive for delete to authenticated
using ((select public.is_admin()));

commit;
