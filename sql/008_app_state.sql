-- Small server-wide values that should survive a redeploy (e.g. which Gemini models
-- answered the last startup check, so the next start doesn't spend requests again).
create table if not exists app_state (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table app_state enable row level security;
