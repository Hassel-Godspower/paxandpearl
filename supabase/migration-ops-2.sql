-- Pax & Pearl ops: migration 2 (run after migration-ops.sql). Safe to run more than once.
-- Adds: enquiry tracking on visits, one row per selected service on a visit, and per-service consent records.

alter table visits add column if not exists enquiry_category text;
alter table visits add column if not exists enquiry_status text
  check (enquiry_status in ('open', 'pending', 'resolved', 'converted'));

create table if not exists visit_services (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references visits(id),
  client_id uuid not null references clients(id),
  service_key text not null,
  -- requested -> consent_pending -> approved -> completed. hold, decline and postpone can be set at any point before completion.
  status text not null default 'requested'
    check (status in ('requested', 'consent_pending', 'approved', 'held', 'declined', 'postponed', 'completed')),
  decision_note text,
  decided_by uuid references auth.users(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (visit_id, service_key)
);

-- Consent for one service on one visit. Written once; never edited or deleted.
create table if not exists consent_records (
  id uuid primary key default gen_random_uuid(),
  visit_service_id uuid not null references visit_services(id),
  client_id uuid not null references clients(id),
  service_key text not null,
  form_version int not null,
  statements jsonb not null,
  status text not null default 'accepted' check (status in ('accepted', 'declined')),
  signed_name text not null,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);

drop trigger if exists no_delete_visit_services on visit_services;
create trigger no_delete_visit_services before delete on visit_services
  for each row execute function prevent_history_change();
drop trigger if exists no_change_consent_records on consent_records;
create trigger no_change_consent_records before update or delete on consent_records
  for each row execute function prevent_history_change();

alter table visit_services enable row level security;
alter table consent_records enable row level security;
-- No policies: the browser cannot read these tables. The server uses the service-role key.
