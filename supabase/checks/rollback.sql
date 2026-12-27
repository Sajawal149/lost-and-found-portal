-- No persistent test rows or sequence increments. Run with a migration owner.
begin;
insert into campusfind.users (id) values (-1),(-2),(-3);
insert into campusfind.items
  (id, owner, type, title, category, location, day, description, feature, name, email, photo, created)
values (-1,-1,'Found','Practice keys','Keys','Library',current_date,
  'Demo only','blue ribbon','Test','test@example.org',decode('00ff','hex'),1000);
insert into campusfind.saved values (-2,-1);
insert into campusfind.sessions values ('test-only',-2,10000);
insert into campusfind.claims (id,item,user_id,name,email,proof,state,pickup)
values (-1,-1,-2,'Test','owner@example.org','blue ribbon','Approved','Library');
update campusfind.items set status='Reserved' where id=-1;
do $$
begin
  begin
    insert into campusfind.claims (id,item,user_id,name,email,proof,state,pickup)
      values (-2,-1,-3,'Other','other@example.org','blue ribbon','Approved','Library');
    raise exception 'Duplicate reservation accepted';
  exception when unique_violation then null;
  end;
  if has_schema_privilege('anon','campusfind','usage') or
     has_schema_privilege('authenticated','campusfind','usage') then
    raise exception 'Unexpected browser access';
  end if;
end $$;
update campusfind.claims set state='Returned', pickup=null where id=-1;
update campusfind.items set status='Returned', returned=2000 where id=-1;
select status, octet_length(photo) as photo_bytes from campusfind.items where id=-1;
alter schema campusfind rename to campusfind_parked;
do $preserve$
begin
  if (select count(*) from campusfind_parked.items where id=-1 and photo=decode('00ff','hex')) <> 1 then
    raise exception 'Parked photo missing';
  end if;
end $preserve$;
alter schema campusfind_parked rename to campusfind;
select status,octet_length(photo) as restored_photo_bytes from campusfind.items where id=-1;
rollback;

select count(*) as tables, bool_and(relrowsecurity) as rls_enabled,
  (select count(*) from campusfind.users) as users,
  (select count(*) from campusfind.items) as items,
  (select count(*) from campusfind.claims) as claims,
  (select count(*) from campusfind.saved) as saved,
  (select count(*) from campusfind.sessions) as sessions,
  to_regnamespace('campusfind_parked') is null as normal_schema
from pg_class where relnamespace='campusfind'::regnamespace and relkind='r';
