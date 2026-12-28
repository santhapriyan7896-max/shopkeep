-- The shop's logo: one small picture per shop (the owner app shrinks it before upload).
-- Kept in its own table so the shop row, read on every request, stays small.
create table if not exists shop_logos (
  shop_id uuid primary key references shops(id) on delete cascade,
  mime text not null check (mime in ('image/png', 'image/jpeg', 'image/webp')),
  data text not null,                    -- base64
  updated_at timestamptz not null default now()
);
alter table shop_logos enable row level security;
