-- Stage 2: the scripted party can close several deals, so a deal is keyed by listing and buyer.
alter table deals drop constraint if exists deals_pkey;
alter table deals add primary key (run_id, product_id, listing_id, buyer_handle);
alter table rounds add column if not exists treatment jsonb;
alter table rounds add column if not exists scripted jsonb;
