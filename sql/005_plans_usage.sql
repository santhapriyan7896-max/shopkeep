-- Which plan a shop is on (set by a Shopkeep admin; empty = trial / not billed yet),
-- and which usage warnings were already sent this month.
alter table shops add column if not exists plan text;
create table if not exists usage_alerts (
  shop_id uuid not null references shops(id) on delete cascade,
  month text not null,          -- e.g. 2026-12 (India time)
  threshold int not null,       -- 80 or 100 (percent)
  created_at timestamptz not null default now(),
  primary key (shop_id, month, threshold)
);
alter table usage_alerts enable row level security;
create index if not exists messages_customer_time on messages (shop_id, created_at) where sender = 'customer';
