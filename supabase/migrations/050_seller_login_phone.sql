begin;

alter table public.users add column seller_login_phone text
  check (seller_login_phone ~ '^[+]584(12|14|16|22|24|26)[0-9]{7}$');

create unique index users_seller_login_phone_key
on public.users (seller_login_phone) where seller_login_phone is not null;

create or replace function public.protect_user_privileged_columns()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if (new.role_id, new.is_active, new.email, new.seller_login_phone)
       is distinct from (old.role_id, old.is_active, old.email, old.seller_login_phone)
       and not public.is_admin() then
      raise exception 'Solo un administrador activo puede cambiar el acceso de una cuenta' using errcode = '42501';
    end if;
    if new.delivery_status is distinct from old.delivery_status and not public.is_manager_or_admin() then
      raise exception 'No puedes modificar estos datos' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create function public.close_seller_sessions(p_user_id uuid)
returns void language sql security definer set search_path = ''
as $$
  delete from auth.sessions s
  using public.users u, public.roles r
  where s.user_id = p_user_id and u.id = s.user_id
    and r.id = u.role_id and r.name = 'seller';
$$;

revoke all on function public.close_seller_sessions(uuid) from public, anon, authenticated;
grant execute on function public.close_seller_sessions(uuid) to service_role;

commit;
