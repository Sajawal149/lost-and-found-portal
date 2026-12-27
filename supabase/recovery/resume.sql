-- Resume only after checking the application version and data.
begin;
set local lock_timeout = '5s';
alter schema campusfind_parked rename to campusfind;
commit;
