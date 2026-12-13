-- Founding-spot applications from the landing page (one per Instagram handle).
-- Only Shopkeep admins see them, in the owner app's Settings.
create table if not exists applications (
  id uuid primary key default gen_random_uuid(),
  shop_name text not null,
  instagram text not null unique,
  whatsapp text not null,
  sells text not null default '',
  dms_per_day text not null default '',
  city text not null default '',
  status text not null default 'new',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table applications enable row level security;
