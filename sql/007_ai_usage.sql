-- AI requests per day (India time), split by what made them, for the admin usage line.
create table if not exists ai_usage (
  day date not null,
  source text not null,
  model text not null,
  requests int not null default 0,
  errors int not null default 0,
  limit_hits int not null default 0,
  primary key (day, source, model)
);
alter table ai_usage enable row level security;
