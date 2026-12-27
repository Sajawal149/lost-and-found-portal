-- Stop all CampusFind writers before using this. This preserves data in place.
begin;
set local lock_timeout = '5s';
alter schema campusfind rename to campusfind_parked;
commit;
