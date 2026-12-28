-- Units left of a product that has no sizes. null = the shop doesn't count it, so it never sells out.
-- Products with sizes keep their stock in `sizes`, and this stays null.
alter table products add column if not exists stock int check (stock >= 0);
