begin;

create function public.reject_seller_changes_after_delivery()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if (old.status = 'completed' or old.delivered_at is not null)
    and public.admin_panel_role() = 'seller' then
    raise exception 'El pedido ya fue completado y quedó en solo lectura' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.reject_seller_changes_after_delivery() from public, anon, authenticated;

create trigger lock_completed_seller_orders
before update on public.orders
for each row execute function public.reject_seller_changes_after_delivery();

commit;
