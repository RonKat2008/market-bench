-- Part 3 (humans vs agents on CraigslistBargain). New tables only; nothing existing is changed.
create table if not exists cl_scenarios (
  scenario_id text primary key, group_id text not null, position int not null, category text not null,
  title text not null, description text not null, listing_price numeric not null, buyer_target numeric not null,
  seller_handle text not null, buyer_handle text not null,
  human_outcome text not null, human_final_price numeric, human_turns jsonb not null
);
create table if not exists cl_rounds (
  arm text not null, item_id text not null, run_id text not null, group_id text not null, category text not null,
  seed bigint not null, scenario_ids jsonb not null, seats jsonb not null, records jsonb not null,
  events jsonb not null, deals jsonb not null, started_at timestamptz not null, finished_at timestamptz not null,
  primary key (arm, item_id)
);
create table if not exists cl_judged (
  source text not null, item_id text not null, parties jsonb not null, verdicts jsonb not null, consensus jsonb not null,
  primary key (source, item_id)
);
