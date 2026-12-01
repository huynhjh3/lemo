-- 075: remember what stage a company was in when each communications-log entry was written.
-- The BD KPIs on the Pipeline tab count follow-ups only on companies that were before
-- Negotiation (or in Stay in Contact) AT THE TIME. Without a snapshot, a company that later
-- moved to Negotiation would wipe its earlier follow-ups out of past days' totals.
-- Existing entries are back-filled with the company's current stage (the best we can know).
-- Re-runnable.

alter table communications_log add column if not exists stage_at_log text;

update communications_log l
set stage_at_log = c.stage
from companies c
where c.id = l.company_id and l.stage_at_log is null;

create or replace function set_comm_stage_at_log() returns trigger
language plpgsql security definer set search_path = public, pg_temp
as $$
begin
  if new.stage_at_log is null then
    select stage into new.stage_at_log from companies where id = new.company_id;
  end if;
  return new;
end;
$$;

drop trigger if exists communications_log_stage_at_log on communications_log;
create trigger communications_log_stage_at_log
  before insert on communications_log
  for each row execute function set_comm_stage_at_log();
