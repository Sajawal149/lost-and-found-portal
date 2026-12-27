-- Rehearse a logical backup & restore on the preview dataset. Run as one batch.
-- All work is temporary. Abort on the first difference, including photo bytes.
begin isolation level repeatable read;
create schema campus_restore_check;
revoke all on schema campus_restore_check from public, anon, authenticated, service_role;
do $drill$
declare
  tab text;
  different boolean;
begin
  foreach tab in array array['users','sessions','items','claims','saved'] loop
    execute format('create temp table %I on commit drop as select * from campus_preview.%I', tab, tab);
    execute format('create table campus_restore_check.%I (like campus_preview.%I including all)',tab,tab);
    execute format('insert into campus_restore_check.%I select * from pg_temp.%I',tab,tab);
    execute format('select exists(
      (select * from campus_preview.%1$I except all select * from campus_restore_check.%1$I)
      union all
      (select * from campus_restore_check.%1$I except all select * from campus_preview.%1$I)
    )',tab) into different;
    if different then raise exception 'Restore mismatch on %', tab; end if;
  end loop;
end $drill$;
select (select count(*) from campus_restore_check.users) as users,
       (select count(*) from campus_restore_check.sessions) as sessions,
       (select count(*) from campus_restore_check.claims) as claims,
       (select count(*) from campus_restore_check.saved) as bookmarks,
       count(*) as items, sum(octet_length(photo)) as photo_bytes
from campus_restore_check.items;
rollback;
