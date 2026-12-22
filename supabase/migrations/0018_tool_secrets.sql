-- Values Busy Link needs but that never go into the code or the app (first one: the Busy MS Access file password).
-- Closed to the app and the control panel's browser: no policies, no grants. Only the busy-link server function reads it
-- (service role), and only for a signed-in Busy Link whose client has writing switched on.
create table if not exists tool_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now()
);
alter table tool_secrets enable row level security;
revoke all on tool_secrets from anon, authenticated;
