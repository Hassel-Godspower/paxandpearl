-- Pax & Pearl ops: migration 3 (run after migration-ops-2.sql). Safe to run more than once.
-- Adds: the staff member attached to each booked service on a visit.
alter table visit_services add column if not exists staff_user_id uuid references auth.users(id);
