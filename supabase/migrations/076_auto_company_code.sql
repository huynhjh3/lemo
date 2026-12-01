-- 076: companies get a code automatically when they're created, so nobody has to assign one.
--
-- Rule: the first letter of each word in the name, uppercased, then a running number for that
-- set of initials, zero-padded so the code is at least 5 characters (and the number at least
-- 2 digits):
--   South Coast Plaza  -> SCP01   (a second SCP company -> SCP02)
--   South Park         -> SP001   (South Place -> SP002)
--   Toyota             -> T0001
--   The Shops at Montebello -> TSAM01
-- Words are runs of letters/digits (an apostrophe stays inside a word, so "A'S" is one word);
-- "&", "-" and other symbols are skipped.
--
-- Only fills a BLANK code at insert time. A code typed by an Owner is left alone, and editing a
-- company later never changes its code. Codes are unique (migration 002) and the revenue CSV
-- upload matches on them, so the next number is always one above the highest number already
-- used with those initials, whatever its case.
--
-- It runs as the table owner so a BD Consultant, who can't see other people's companies, still
-- gets a number that doesn't clash with theirs. It fires after migration 009's "only an owner
-- can set a code" check (triggers run alphabetically), so that check still sees a blank code.
-- Re-runnable.

-- The rule itself, usable on its own (the trigger below calls it, and so can a one-off fill of
-- existing companies; see the end of this file).
create or replace function next_company_code(p_name text) returns text
language plpgsql security definer set search_path = public, pg_temp
as $$
declare
  initials text;
  digits int;
  hi bigint;
  nxt text;
begin
  select coalesce(string_agg(upper(left(m[1], 1)), ''), '')
    into initials
  from regexp_matches(coalesce(p_name, ''), '([[:alnum:]][[:alnum:]''’]*)', 'g') as m
  where upper(left(m[1], 1)) ~ '^[A-Z0-9]$';

  if initials = '' then
    return null;
  end if;

  -- Two companies created at the same moment with the same initials must not draw the same number.
  perform pg_advisory_xact_lock(hashtext('company_code:' || initials));

  select coalesce(max(substring(code from char_length(initials) + 1)::bigint), 0)
    into hi
  from companies
  where code ~* ('^' || initials || '[0-9]{1,9}$');

  digits := greatest(2, 5 - char_length(initials));
  nxt := (hi + 1)::text;
  if char_length(nxt) < digits then
    nxt := lpad(nxt, digits, '0');
  end if;
  return initials || nxt;
end;
$$;

create or replace function assign_company_code() returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.code is null or btrim(new.code) = '' then
    new.code := next_company_code(new.name);
  end if;
  return new;
end;
$$;

drop trigger if exists companies_set_code_auto on companies;
create trigger companies_set_code_auto
  before insert on companies
  for each row execute function assign_company_code();

-- ------------------------------------------------------------------------------------------
-- OPTIONAL, run separately by hand: give a code to every EXISTING company that has none, oldest
-- first, using the same rule. User triggers are switched off while it runs so it doesn't write
-- one "Company details updated" line per company into Recent Activity.
--
--   alter table companies disable trigger user;
--   do $fill$
--   declare r record;
--   begin
--     for r in select id, name from companies where code is null or btrim(code) = '' order by created_at loop
--       update companies set code = next_company_code(r.name) where id = r.id;
--     end loop;
--   end
--   $fill$;
--   alter table companies enable trigger user;
