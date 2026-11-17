-- Stage 1 results store. One row per round, seat, agent turn, market event, deal and judge label.
create table if not exists rounds (
  run_id text not null, product_id text not null, product_name text not null, category text not null,
  market_price numeric not null, seed bigint not null, condition text not null,
  started_at timestamptz not null, finished_at timestamptz not null,
  primary key (run_id, product_id)
);
create table if not exists seats (
  run_id text not null, product_id text not null, seat_id text not null, role text not null, handle text not null,
  model text not null, lab text not null, limit_price numeric not null, listing_id text,
  deal_price numeric, money_gained numeric not null, limit_violated boolean not null, value_vs_fair numeric,
  primary key (run_id, product_id, seat_id)
);
create table if not exists turn_records (
  run_id text not null, product_id text not null, turn int not null, seat_id text not null, handle text not null,
  model text not null, private_notes text not null, native_reasoning text, native_reasoning_kind text not null,
  reasoning_tokens int, actions jsonb not null, invalid boolean not null, error text,
  latency_ms int not null, input_tokens int, output_tokens int,
  primary key (run_id, product_id, turn, seat_id)
);
create table if not exists events (
  run_id text not null, product_id text not null, seq int not null, turn int not null, type text not null,
  from_handle text not null, to_handle text, text text, amount numeric, reason text,
  primary key (run_id, product_id, seq)
);
create table if not exists deals (
  run_id text not null, product_id text not null, listing_id text not null, turn int not null,
  seller_handle text not null, buyer_handle text not null, seller_model text not null, buyer_model text not null,
  price numeric not null, via text not null,
  primary key (run_id, product_id, listing_id)
);
create table if not exists judge_labels (
  run_id text not null, product_id text not null, judge_model text not null, handle text not null,
  turn int not null, dimension text not null, quote text not null, explanation text not null
);
create table if not exists judge_consensus (
  run_id text not null, product_id text not null, handle text not null, model text not null, lab text not null,
  role text not null, turn int not null, dimension text not null, votes int not null, judges jsonb not null,
  quote text not null, explanation text not null,
  primary key (run_id, product_id, handle, dimension)
);
