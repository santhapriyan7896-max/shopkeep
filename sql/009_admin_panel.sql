-- Admin panel: when each shop's Shopkeep fee is due, the payments received, and lead notes.
-- Dates are kept as 'YYYY-MM-DD' text in India time, so no driver or server timezone can
-- shift them by a day.
alter table shops add column if not exists due_on text check (due_on ~ '^\d{4}-\d{2}-\d{2}$'); -- next payment; null = not billed
alter table shops add column if not exists on_trial boolean not null default false;
alter table shops add column if not exists paused_by_admin boolean not null default false;
alter table shops add column if not exists subscription_id text unique;                       -- Razorpay sub_…
alter table shops add column if not exists subscription_status text not null default '';
alter table shops add column if not exists admin_notes text not null default '';
alter table shops add column if not exists owner_whatsapp text not null default '';

create table if not exists billing_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references shops(id) on delete set null, -- null: a Razorpay payment we couldn't match yet
  amount int not null,                                  -- rupees
  method text not null,
  paid_on text not null,
  covers_until text,                                    -- the shop's due date after this payment
  prev_due_on text,                                     -- …and before it, so a mistake can be undone
  prev_on_trial boolean not null default false,
  ref text unique,                                      -- Razorpay payment id: a repeated webhook counts once
  subscription_id text,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists billing_payments_shop on billing_payments (shop_id, created_at desc);
alter table billing_payments enable row level security;

-- Which billing alerts a shop already got for a due date.
create table if not exists billing_alerts (
  shop_id uuid not null references shops(id) on delete cascade,
  due_on text not null,
  kind text not null,
  created_at timestamptz not null default now(),
  primary key (shop_id, due_on, kind)
);
alter table billing_alerts enable row level security;

-- Leads: website applications plus the ones added by hand or from a sheet.
alter table applications add column if not exists notes text not null default '';
alter table applications add column if not exists next_on text check (next_on ~ '^\d{4}-\d{2}-\d{2}$');
alter table applications add column if not exists source text not null default 'website';
