-- APTA Empowers — PART 9: safe one-at-a-time deletes for staff, with an audit log (run after part 8). Idempotent.
--
-- Staff and admins can delete an application, progress report, beneficiary or partner, but
-- only through apta_delete_record(): one record per call, and only when the caller types
-- the record's name exactly. The check runs in the database, so a script can't skip it or
-- wipe a whole table in one request. Every delete is written to deletion_log.
-- Ledger entries (transactions) are deliberately not deletable here: correct them with a
-- reversing entry so the accounts stay auditable.

create table if not exists deletion_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id text not null,
  label text,
  deleted_by text,
  deleted_by_email text,
  deleted_at timestamptz not null default now()
);
alter table deletion_log enable row level security;
-- Admins can read the log; nobody can write, edit or delete it through the API.
drop policy if exists deletion_log_select on deletion_log;
create policy deletion_log_select on deletion_log for select to authenticated using (apta_role() = 'admin');

create or replace function apta_delete_record(p_table text, p_id text, p_confirm text) returns void as $$
declare
  lbl text;
  me text := apta_my_id();
begin
  if not apta_is_staff() then
    raise exception 'Only staff can delete records' using errcode = '42501';
  end if;
  if p_table not in ('applications', 'progress_reports', 'beneficiaries', 'partners') then
    raise exception 'This kind of record can''t be deleted';
  end if;

  execute format('select coalesce(nullif(btrim(%s), ''''), id) from %I where id = $1',
                 case p_table when 'beneficiaries' then 'name'
                              when 'partners' then 'org_name'
                              else 'student_name' end,
                 p_table)
    into lbl using p_id;
  if lbl is null then
    raise exception 'Record not found (it may already be deleted)';
  end if;
  if lower(btrim(coalesce(p_confirm, ''))) <> lower(lbl) then
    raise exception 'The name you typed doesn''t match';
  end if;

  execute format('delete from %I where id = $1', p_table) using p_id;
  insert into deletion_log (table_name, record_id, label, deleted_by, deleted_by_email)
  values (p_table, p_id, lbl, me, (select email from user_accounts where id = me));
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function apta_delete_record(text, text, text) from public, anon;
grant execute on function apta_delete_record(text, text, text) to authenticated;

-- Done.
