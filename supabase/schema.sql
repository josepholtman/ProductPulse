-- ProductPulse v2 schema. Safe to run more than once.
-- Leaves your existing V1 "feedback" table untouched.

create table if not exists pp_reviews (
  id               text primary key,          -- appstore:<app_id>:<review_id>
  product_slug     text not null,
  title            text,
  body             text not null,
  rating           smallint not null check (rating between 1 and 5),
  app_version      text,
  review_date      date,
  fetched_at       timestamptz not null default now(),
  sentiment        text,                      -- pos | neu | neg
  themes           text[],
  feature_request  text,
  competitor       text,
  classified_at    timestamptz,
  classify_model   text
);
create index if not exists pp_reviews_product_date on pp_reviews (product_slug, review_date desc);
create index if not exists pp_reviews_unclassified on pp_reviews (product_slug) where classified_at is null;

create table if not exists pp_app_snapshots (
  id             bigserial primary key,
  product_slug   text not null,
  captured_at    timestamptz not null default now(),
  avg_rating     numeric,
  rating_count   bigint,
  version        text,
  version_date   timestamptz,
  release_notes  text
);
create index if not exists pp_app_snapshots_product on pp_app_snapshots (product_slug, captured_at desc);

create table if not exists pp_competitor_snapshots (
  id               bigserial primary key,
  product_slug     text not null,
  competitor_name  text not null,
  track_name       text,
  app_id           text,
  avg_rating       numeric,
  rating_count     bigint,
  captured_at      timestamptz not null default now()
);
create index if not exists pp_comp_product on pp_competitor_snapshots (product_slug, captured_at desc);

create table if not exists pp_mentions (
  id            text primary key,             -- source + hash of url
  product_slug  text not null,
  source        text not null,                -- news | hn
  title         text not null,
  url           text,
  publisher     text,
  published_at  timestamptz,
  points        int,
  comments      int,
  fetched_at    timestamptz not null default now()
);
create index if not exists pp_mentions_product on pp_mentions (product_slug, published_at desc);

create table if not exists pp_insights (
  id              bigserial primary key,
  product_slug    text not null,
  created_at      timestamptz not null default now(),
  model           text,
  reviews_total   int,
  payload         jsonb not null,
  input_tokens    int,
  output_tokens   int,
  cost_usd        numeric
);
create index if not exists pp_insights_product on pp_insights (product_slug, created_at desc);

create table if not exists pp_runs (
  id           bigserial primary key,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz,
  status       text,
  cost_usd     numeric default 0,
  log          text
);

-- Lock everything down: only the server key used by GitHub Actions can read/write.
alter table pp_reviews              enable row level security;
alter table pp_app_snapshots        enable row level security;
alter table pp_competitor_snapshots enable row level security;
alter table pp_mentions             enable row level security;
alter table pp_insights             enable row level security;
alter table pp_runs                 enable row level security;

-- Newer Supabase projects need explicit grants for the server key.
grant usage on schema public to service_role;
grant select, insert, update, delete on
  pp_reviews, pp_app_snapshots, pp_competitor_snapshots, pp_mentions, pp_insights, pp_runs
to service_role;
grant usage, select on sequence
  pp_app_snapshots_id_seq, pp_competitor_snapshots_id_seq, pp_insights_id_seq, pp_runs_id_seq
to service_role;
