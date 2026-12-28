-- "Continue with Google". google_sub is Google's permanent id for the account (an email
-- can change hands, this can't). Accounts made with Google have no usable password_hash
-- until their owner sets one.
alter table users add column if not exists google_sub text unique;
