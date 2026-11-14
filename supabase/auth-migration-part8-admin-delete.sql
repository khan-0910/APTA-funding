-- APTA Empowers — PART 8: admin account deletion + tamper-proof sign-in records (run after part 7). Idempotent.

-- ---------- 1) Sign-in count and time can only be written by the database ----------
-- Same guard as part 3, plus login_count / last_login_at, so a student can't fake them.
create or replace function apta_guard_account() returns trigger as $$
begin
  if auth.role() in ('anon', 'authenticated') and coalesce(apta_role(), '') <> 'admin' then
    if tg_op = 'INSERT' and new.role <> 'student' then
      raise exception 'Only an admin can create staff or admin accounts';
    end if;
    if tg_op = 'UPDATE' and (
         new.role is distinct from old.role
      or new.status is distinct from old.status
      or new.email is distinct from old.email
      or new.auth_uid is distinct from old.auth_uid
      or new.password_hash is distinct from old.password_hash
      or new.login_count is distinct from old.login_count
      or new.last_login_at is distinct from old.last_login_at) then
      raise exception 'Only an admin can change role, status, email or login link';
    end if;
  end if;
  return new;
end;
$$ language plpgsql security definer set search_path = public;

-- ---------- 2) Record every successful sign-in server-side ----------
-- Supabase Auth stamps auth.users.last_sign_in_at on each sign-in, including ones made
-- straight against the API, so this log can't be skipped by bypassing the website.
create or replace function apta_record_sign_in() returns trigger as $$
declare acc user_accounts;
begin
  update user_accounts
     set login_count = login_count + 1, last_login_at = new.last_sign_in_at
   where auth_uid = new.id
   returning * into acc;
  if found then
    insert into login_logs (id, user_id, user_email, role, action, ip_address, user_agent, status, timestamp)
    values ('log-' || replace(gen_random_uuid()::text, '-', ''), acc.id, acc.email, acc.role,
            'LOGIN_SUCCESS', null, 'server', 'success', new.last_sign_in_at);
  end if;
  return new;
exception when others then
  return new; -- bookkeeping must never block a sign-in
end;
$$ language plpgsql security definer set search_path = public;

drop trigger if exists apta_record_sign_in on auth.users;
create trigger apta_record_sign_in after update of last_sign_in_at on auth.users
  for each row when (new.last_sign_in_at is distinct from old.last_sign_in_at)
  execute function apta_record_sign_in();

-- ---------- 3) Admin-only: delete an account and its login ----------
-- Removes the app profile and the Supabase Auth user (so the email can sign up again).
-- Applications, reports and uploaded documents stay as the organisation's records.
create or replace function apta_admin_delete_account(target_id text) returns void as $$
declare t user_accounts;
begin
  if coalesce(apta_role(), '') <> 'admin' then
    raise exception 'Only an admin can delete accounts' using errcode = '42501';
  end if;
  select * into t from user_accounts where id = target_id;
  if not found then
    raise exception 'Account not found';
  end if;
  if t.auth_uid = auth.uid() then
    raise exception 'You can''t delete your own account';
  end if;
  if t.role = 'admin' and t.status = 'active'
     and (select count(*) from user_accounts where role = 'admin' and status = 'active' and id <> t.id) = 0 then
    raise exception 'At least one active admin is required';
  end if;
  delete from user_accounts where id = t.id;
  if t.auth_uid is not null then
    delete from auth.users where id = t.auth_uid;
  end if;
end;
$$ language plpgsql security definer set search_path = public;

revoke execute on function apta_admin_delete_account(text) from public, anon;
grant execute on function apta_admin_delete_account(text) to authenticated;

-- Done.
