begin;

create policy "Only admins can insert the home marketing popup"
on public.store_settings as restrictive for insert to authenticated
with check (key <> 'home_marketing_popup' or (select public.is_admin()));

create policy "Only admins can update the home marketing popup"
on public.store_settings as restrictive for update to authenticated
using (key <> 'home_marketing_popup' or (select public.is_admin()))
with check (key <> 'home_marketing_popup' or (select public.is_admin()));

create policy "Only admins can delete the home marketing popup"
on public.store_settings as restrictive for delete to authenticated
using (key <> 'home_marketing_popup' or (select public.is_admin()));

create policy "Only admins can upload home marketing images"
on storage.objects as restrictive for insert to authenticated
with check (bucket_id <> 'admin-app' or split_part(name, '/', 1) <> 'marketing-popup' or (select public.is_admin()));

create policy "Only admins can update home marketing images"
on storage.objects as restrictive for update to authenticated
using (bucket_id <> 'admin-app' or split_part(name, '/', 1) <> 'marketing-popup' or (select public.is_admin()))
with check (bucket_id <> 'admin-app' or split_part(name, '/', 1) <> 'marketing-popup' or (select public.is_admin()));

create policy "Only admins can delete home marketing images"
on storage.objects as restrictive for delete to authenticated
using (bucket_id <> 'admin-app' or split_part(name, '/', 1) <> 'marketing-popup' or (select public.is_admin()));

commit;
