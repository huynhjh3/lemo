-- 076: companies get a code automatically when they're created, so nobody has to assign one.
--
-- Rule: a code is at most 5 characters and always ends in a number. It is the first letter of each
-- word in the name, uppercased (at most the first 3 words), then a running number for that set of
-- initials, zero-padded to fill the 5 characters:
--   South Coast Plaza  -> SCP01   (a second SCP company -> SCP02)
--   South Park         -> SP001   (South Place -> SP002)
--   Toyota             -> T0001
--   The Shops at Montebello -> TSA01   (only the first 3 words count)
-- Words are runs of letters/digits (an apostrophe stays inside a word, so "A'S" is one word);
-- "&", "-" and other symbols are skipped. If a prefix runs out of numbers (SCP99 is the last
-- 3-letter one), the next company uses one letter fewer (SC001), and so on down to one letter.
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
  n int;
  prefix text;
  digits int;
  hi bigint;
begin
  select coalesce(string_agg(upper(left(m[1], 1)), ''), '')
    into initials
  from regexp_matches(coalesce(p_name, ''), '([[:alnum:]][[:alnum:]''’]*)', 'g') as m
  where upper(left(m[1], 1)) ~ '^[A-Z0-9]$';

  if initials = '' then
    return null;
  end if;

  -- Up to 3 initials (a 5-character code needs at least 2 digits); fewer letters if the number runs out.
  for n in reverse least(3, char_length(initials))..1 loop
    prefix := left(initials, n);
    digits := 5 - n;

    -- Two companies created at the same moment with the same initials must not draw the same number.
    perform pg_advisory_xact_lock(hashtext('company_code:' || prefix));

    select coalesce(max(substring(code from n + 1)::bigint), 0)
      into hi
    from companies
    where code ~* ('^' || prefix || '[0-9]{1,9}$');

    if hi + 1 <= power(10, digits)::bigint - 1 then
      return prefix || lpad((hi + 1)::text, digits, '0');
    end if;
  end loop;

  return null;  -- every prefix is full; the Owner assigns one by hand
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
