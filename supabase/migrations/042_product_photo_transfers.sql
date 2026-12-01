create table public.product_photo_transfers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  token_hash text not null,
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  mime text,
  image_base64 text
);

alter table public.product_photo_transfers enable row level security;
revoke all on public.product_photo_transfers from anon, authenticated;
grant select, insert, update, delete on public.product_photo_transfers to service_role;
create index product_photo_transfers_expiration on public.product_photo_transfers(expires_at);
