-- One-time invite links: an admin makes one per shop; it creates one account and then
-- stops working. Only a hash of the token is looked up; the token itself is kept
-- encrypted so the admin can copy the link again before it's used.
create table if not exists invites (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  token_enc text not null,
  shop_name text not null default '',
  plan text,
  application_id uuid references applications(id) on delete set null,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_by uuid references users(id) on delete set null
);
alter table invites enable row level security;
