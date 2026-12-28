-- Product photos: shown in the owner app and sent to customers who ask about the product.
-- Instagram fetches them by address, so anyone who has a photo's (random) id can open it.
-- PNG and JPEG only: Instagram messages don't take WebP.
create table if not exists product_photos (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  mime text not null check (mime in ('image/png', 'image/jpeg')),
  data text not null,                    -- base64
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists product_photos_product on product_photos (product_id, created_at);
alter table product_photos enable row level security;
