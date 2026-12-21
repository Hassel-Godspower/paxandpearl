-- Pax & Pearl: staff accounts, client register, visits and consultations (phase 1).
-- Run once in Supabase -> SQL Editor. Safe to re-run.
-- Health answers are restricted: only owner and therapist roles can read them (enforced in api/staff.js).
-- Row Level Security is ON with no policies, so the browser's anon key cannot read or write these tables.
-- All access goes through the server (service-role key), which checks the staff role on every call.

create extension if not exists pgcrypto;

-- 1. Staff accounts and roles. A staff member signs in with a Supabase Auth account that has a row here.
create table if not exists staff_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  role text not null check (role in ('owner', 'manager', 'reception', 'therapist')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- 2. One record per person. Phone is the identifier for returning clients (one phone = one client).
create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  phone text not null unique,
  email text,
  date_of_birth date,
  home_address text,
  emergency_contact text,
  profile_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Each visit is its own record. visit_date is the Lagos calendar day, so each day has its own register.
create table if not exists visits (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),
  visit_date date not null,
  purpose text not null check (purpose in ('inquiry', 'booking', 'walk_in', 'follow_up')),
  services text[] not null default '{}',
  status text not null default 'arrived' check (status in ('arrived', 'in_service', 'completed', 'cancelled', 'no_show')),
  note text,
  check_in timestamptz not null default now(),
  check_out timestamptz,
  staff_user_id uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists visits_by_day on visits (visit_date, check_in);
create index if not exists visits_by_client on visits (client_id, visit_date);

-- 4. A consultation belongs to a client (and usually a visit). Forms are recorded with their version.
create table if not exists consultations (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id),
  visit_id uuid references visits(id),
  services text[] not null,
  form_versions jsonb not null,
  consent_name text not null,
  consent_at timestamptz not null default now(),
  therapist_user_id uuid references auth.users(id),
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
create index if not exists consultations_by_client on consultations (client_id, created_at);

-- 5. One row per answer, storing the exact question wording used at the time.
create table if not exists consultation_responses (
  id bigserial primary key,
  consultation_id uuid not null references consultations(id),
  service text not null,
  question_key text not null,
  question_text text not null,
  answer text,
  created_at timestamptz not null default now()
);
create index if not exists consultation_responses_by_consultation on consultation_responses (consultation_id);

-- 6. Audit trail. Metadata holds ids and field names only, never health answers.
create table if not exists audit_logs (
  id bigserial primary key,
  actor_user_id uuid,
  action text not null,
  record_type text not null,
  record_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Historical records are never deleted, and the audit trail is never changed.
create or replace function prevent_history_change() returns trigger language plpgsql as $$
begin
  raise exception 'Records in % cannot be deleted or changed.', tg_table_name;
end $$;

drop trigger if exists no_delete_visits on visits;
create trigger no_delete_visits before delete on visits for each row execute function prevent_history_change();
drop trigger if exists no_delete_consultations on consultations;
create trigger no_delete_consultations before delete or update on consultations for each row execute function prevent_history_change();
drop trigger if exists no_change_responses on consultation_responses;
create trigger no_change_responses before update or delete on consultation_responses for each row execute function prevent_history_change();
drop trigger if exists no_change_audit on audit_logs;
create trigger no_change_audit before update or delete on audit_logs for each row execute function prevent_history_change();

-- 7. Saves one consultation and all its answers in one transaction. Either everything is saved, or nothing is.
create or replace function save_consultation(
  p_client uuid, p_visit uuid, p_therapist uuid, p_created_by uuid,
  p_services text[], p_form_versions jsonb, p_consent_name text, p_responses jsonb
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
  r jsonb;
begin
  insert into consultations (client_id, visit_id, services, form_versions, consent_name, therapist_user_id, created_by)
  values (p_client, p_visit, p_services, p_form_versions, p_consent_name, p_therapist, p_created_by)
  returning id into new_id;

  for r in select * from jsonb_array_elements(p_responses) loop
    insert into consultation_responses (consultation_id, service, question_key, question_text, answer)
    values (new_id, r->>'service', r->>'question_key', r->>'question_text', r->>'answer');
  end loop;

  return new_id;
end $$;

-- Lock every table to the server. Only the service-role key (server code) gets through.
alter table staff_roles enable row level security;
alter table clients enable row level security;
alter table visits enable row level security;
alter table consultations enable row level security;
alter table consultation_responses enable row level security;
alter table audit_logs enable row level security;
revoke all on function save_consultation(uuid, uuid, uuid, uuid, text[], jsonb, text, jsonb) from public, anon, authenticated;
