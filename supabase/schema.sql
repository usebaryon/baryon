-- BARYON storage. Run once in the Supabase SQL editor.
-- The server reads and writes with the service role key; browsers never talk to these tables.

create table if not exists briefs (
  id text primary key,                 -- UTC date, YYYY-MM-DD
  created_at timestamptz not null default now(),
  headline text not null,
  summary text not null,
  notes jsonb not null default '[]',
  sources jsonb not null default '[]'
);

create table if not exists orders (
  id uuid primary key,
  vault text not null,                 -- lowercased vault address
  kind text not null check (kind in ('rule', 'dca', 'rebalance')),
  text text not null,
  symbol text not null,
  side text not null check (side in ('buy', 'sell')),
  amount_usd numeric not null check (amount_usd > 0),
  trigger jsonb,
  every_hours integer,
  cooldown_hours integer not null default 24,
  next_at timestamptz,
  last_fired_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists orders_vault_idx on orders (vault);
create index if not exists orders_active_idx on orders (active) where active;

create table if not exists council (
  id uuid primary key,
  vault text,                          -- null = shared note (daily brief)
  agent text not null check (agent in ('researcher', 'trader', 'saver')),
  kind text not null check (kind in ('note', 'trade', 'skip', 'error')),
  text text not null,
  tx text,
  at timestamptz not null default now(),
  order_id uuid,                       -- the order a trade, skip or error belongs to
  fill jsonb                           -- trades only: {symbol, side, units, usd, fee, price} from the Traded event
);
alter table orders add column if not exists retry_at timestamptz;
-- stop-loss / take-profit that sells every share; target allocation (rebalancing)
alter table orders add column if not exists sell_all boolean not null default false;
alter table orders add column if not exists targets jsonb;
alter table orders add column if not exists band_pct numeric;
alter table orders drop constraint if exists orders_kind_check;
alter table orders add constraint orders_kind_check check (kind in ('rule', 'dca', 'rebalance'));

-- vaults their owners chose to show on the public board (signed)
create table if not exists listings (
  vault text primary key,              -- lowercased vault address
  listed_at timestamptz not null default now()
);
create table if not exists runs (
  id uuid primary key,
  kind text not null,                  -- desk | research
  at timestamptz not null default now(),
  ms integer not null,
  ok boolean not null,
  report jsonb not null default '{}'::jsonb
);
create index if not exists runs_kind_at_idx on runs (kind, at desc);

create table if not exists run_days (
  id text primary key,                 -- kind:YYYY-MM-DD
  kind text not null,
  day date not null,
  runs integer not null,
  ok integer not null,
  filled integer not null default 0,
  first_at timestamptz not null
);
create index if not exists run_days_kind_day_idx on run_days (kind, day desc);

create table if not exists alerts (
  id uuid primary key,
  chat_id text not null,               -- the Telegram chat that set it, or vault:0x… for an alert set in the app
  symbol text not null,
  kind text not null,                  -- below | above | drop | rise
  value numeric not null,
  created_at timestamptz not null default now(),
  fired_at timestamptz,
  active boolean not null default true
);
create index if not exists alerts_active_idx on alerts (active) where active;
create index if not exists alerts_chat_idx on alerts (chat_id);

create table if not exists push_subs (
  endpoint text not null,              -- the browser's push address
  vault text not null,                 -- lowercased vault address; added after the owner signs
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  primary key (endpoint, vault)
);
create index if not exists push_subs_vault_idx on push_subs (vault);

alter table council add column if not exists order_id uuid;
alter table council add column if not exists fill jsonb;
create index if not exists council_vault_at_idx on council (vault, at desc);

create table if not exists tg_codes (
  code text primary key,               -- one-time code from /link, good for 15 minutes
  chat_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists tg_links (
  chat_id text not null,
  vault text not null,                 -- lowercased vault address; made after the owner signs the code
  linked_at timestamptz not null default now(),
  primary key (chat_id, vault)
);
create index if not exists tg_links_vault_idx on tg_links (vault);

create table if not exists tg_subs (
  chat_id text primary key,            -- gets the brief each weekday
  created_at timestamptz not null default now()
);

create table if not exists snapshots (
  vault text not null,                 -- lowercased vault address
  at timestamptz not null,
  usd numeric not null,                -- USDG plus stocks at pool prices
  primary key (vault, at)
);

create table if not exists used_sigs (
  sig text primary key,                -- an owner signature already acted on; kept a day
  at timestamptz not null default now()
);

create table if not exists rate_hits (
  key text not null,                   -- e.g. chat:<ip>, order:<vault>
  at timestamptz not null default now()
);
create index if not exists rate_hits_key_at_idx on rate_hits (key, at desc);

alter table briefs enable row level security;
alter table orders enable row level security;
alter table council enable row level security;
alter table tg_codes enable row level security;
alter table tg_links enable row level security;
alter table tg_subs enable row level security;
alter table snapshots enable row level security;
alter table used_sigs enable row level security;
alter table rate_hits enable row level security;
alter table listings enable row level security;
alter table runs enable row level security;
alter table run_days enable row level security;
alter table alerts enable row level security;
alter table push_subs enable row level security;
