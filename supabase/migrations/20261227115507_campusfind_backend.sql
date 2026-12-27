-- Replace campusfind with campus_preview for a completely isolated preview.
-- The non-login role only has access to this schema. No client has table access.
create role campusfind_backend nologin noinherit;
grant campusfind_backend to postgres;
grant usage on schema campusfind to campusfind_backend;
grant select,insert,update on campusfind.users,campusfind.items,campusfind.claims to campusfind_backend;
grant select,insert,delete on campusfind.sessions,campusfind.saved to campusfind_backend;
grant usage on all sequences in schema campusfind to campusfind_backend;
create policy backend on campusfind.users to campusfind_backend using (true) with check (true);
create policy backend on campusfind.items to campusfind_backend using (true) with check (true);
create policy backend on campusfind.claims to campusfind_backend using (true) with check (true);
create policy backend on campusfind.saved to campusfind_backend using (true) with check (true);
create policy backend on campusfind.sessions to campusfind_backend using (true) with check (true);

create table campusfind.config (
  singleton boolean primary key default true check (singleton),
  key_digest text not null check(length(key_digest)=64),
  writable boolean not null default false
);
alter table campusfind.config enable row level security;
grant select on campusfind.config to campusfind_backend;
create policy read_settings on campusfind.config for select to campusfind_backend using (true);

-- Fixed operations only. The API authenticates itself before any data access.
create function public.campusfind_api(op text, p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $api$
declare
  secret text := current_setting('request.headers',true)::jsonb->>'x-campus-key';
  can_write boolean;
  uid bigint;
  uname text;
  stamp bigint := floor(extract(epoch from statement_timestamp()) * 1000);
  iid bigint;
  cid bigint;
  report campusfind.items%rowtype;
  claim campusfind.claims%rowtype;
  data jsonb;
  act text := p->>'action';
begin
  select writable into can_write from campusfind.config
    where key_digest = encode(sha256(convert_to(secret,'UTF8')),'hex');
  if can_write is null then raise sqlstate 'PT403' using message='Access denied'; end if;
  if not can_write and op not in ('portal','photo') then
    raise sqlstate 'PT503' using message='Updates are temporarily paused.';
  end if;
  select u.id,u.username into uid,uname from campusfind.sessions s
    join campusfind.users u on u.id=s.user_id where s.token=p->>'token' and s.expires>stamp;
  if op='portal' then
    with events as (
      select created as t,type as event from campusfind.items where status<>'Withdrawn'
      union all select returned,'Returned' from campusfind.items where status='Returned'
    ), counts as (
      select to_char(to_timestamp(t/1000.0) at time zone 'UTC','YYYY-MM') as month,
        count(*) filter(where event='Lost') as lost,
        count(*) filter(where event='Found') as found,
        count(*) filter(where event='Returned') as returned
      from events group by 1
    ), listings as (
      select id,type,title,category,location,day,description,created,status,returned,
        coalesce(owner=uid,false)::int as mine, case when owner=uid then feature end as feature,
        (photo is not null)::int as photo, exists(select 1 from campusfind.saved s
          where s.user_id=uid and s.item=i.id)::int as saved
      from campusfind.items i where returned is null or owner=uid
    ), requests as (
      select c.id,c.item,c.proof,c.state,c.pickup,i.title,i.type,(i.owner=uid)::int as incoming,
        case when i.owner=uid then c.name else i.name end as name,
        case when c.state='Approved' then case when i.owner=uid then c.email else i.email end end as email
      from campusfind.claims c join campusfind.items i on i.id=c.item
      where i.owner=uid or c.user_id=uid
    )
    select jsonb_build_object('now',stamp,'demo',false,'username',uname,
      'stats',coalesce((select jsonb_agg(x order by month desc) from counts x),'[]'),
      'items',coalesce((select jsonb_agg(x order by created desc,id desc) from listings x),'[]'),
      'claims',coalesce((select jsonb_agg(x order by id desc) from requests x),'[]'))
      into data;
    return data;
  elsif op='photo' then
    select jsonb_build_object('photo',encode(photo,'base64')) into data
      from campusfind.items where id=(p->>'id')::bigint and returned is null and photo is not null;
    if not found then raise sqlstate 'PT404' using message='Photo unavailable.'; end if;
    return data;
  elsif op='credentials' then
    select jsonb_build_object('salt',salt,'hash',encode(hash,'hex')) into data
      from campusfind.users where username=p->>'username';
    return coalesce(data,'{}');
  elsif op='logout' then
    delete from campusfind.sessions where token=p->>'token';
    return '{}';
  end if;

  if op='login' then
    select id into uid from campusfind.users where username=p->>'username'
      and hash=decode(p->>'hash','hex');
    if not found then raise sqlstate 'PT401' using message='Invalid login.'; end if;
  elsif uid is null and op in ('register','items','save','claims') then
    insert into campusfind.users default values returning id into uid;
    uname := null;
  end if;
  if uid is null then raise sqlstate 'PT403' using message='Session unavailable.'; end if;
  if op='register' then
    update campusfind.users set username=p->>'username',salt=p->>'salt',hash=decode(p->>'hash','hex')
      where id=uid and username is null;
    if not found then raise sqlstate 'PT409' using message='Sign out first.'; end if;
  end if;
  if op in ('register','login') or not exists(select 1 from campusfind.sessions
    where token=p->>'token' and user_id=uid and expires>stamp) then
    delete from campusfind.sessions where token=p->>'token' or expires<=stamp;
    insert into campusfind.sessions(token,user_id,expires) values(p->>'nextToken',uid,stamp+7776000000);
    data := '{"rotated":true}';
  else
    data := '{}';
  end if;
  if op in ('register','login') then return data; end if;
  if op='items' then
    insert into campusfind.items(owner,type,title,category,location,day,description,feature,name,email,photo,created)
      values(uid,p->>'type',p->>'title',p->>'category',p->>'location',(p->>'day')::date,
        p->>'description',p->>'feature',p->>'name',p->>'email',decode(p->>'photo','base64'),stamp)
      returning id into iid;
    return data || jsonb_build_object('id',iid);
  end if;
  iid := (p->>'id')::bigint;
  if op='review' then
    cid := iid;
    select item into iid from campusfind.claims where id=cid;
  end if;
  -- Every state change locks the parent first, then reads the latest claim.
  select * into report from campusfind.items where id=iid for update;
  if not found then raise sqlstate 'PT404' using message='Report missing.'; end if;
  if op='save' then
    if (p->>'saved')::boolean then
      insert into campusfind.saved values(uid,iid) on conflict do nothing;
    else delete from campusfind.saved where user_id=uid and item=iid; end if;
  elsif op='claims' then
    if report.status<>'Open' then raise sqlstate 'PT409' using message='This item is unavailable.'; end if;
    if report.owner=uid then raise sqlstate 'PT400' using message='You posted this item.'; end if;
    insert into campusfind.claims(item,user_id,name,email,proof)
      values(iid,uid,p->>'name',p->>'email',p->>'proof');
  elsif op='withdraw' then
    if report.owner<>uid or report.status<>'Open' then
      raise sqlstate 'PT403' using message='Only the reporter can withdraw an open listing.';
    end if;
    update campusfind.items set status='Withdrawn',photo=null,returned=stamp where id=iid;
    update campusfind.claims set state='Closed' where item=iid and state='Pending';
  elsif op='review' then
    select * into strict claim from campusfind.claims where id=cid for update;
    if report.owner<>uid and (claim.user_id<>uid or act is distinct from 'cancel') then
      raise sqlstate 'PT403' using message='Request unavailable.';
    end if;
    if act='cancel' and claim.state in ('Pending','Approved') then
      update campusfind.claims set state='Cancelled',pickup=null where id=cid;
      if claim.state='Approved' then update campusfind.items set status='Open' where id=iid; end if;
    elsif act='approve' and claim.state='Pending' and report.status='Open' then
      update campusfind.claims set state='Approved',pickup=p->>'pickup' where id=cid;
      update campusfind.items set status='Reserved' where id=iid;
    elsif act='decline' and claim.state='Pending' then
      update campusfind.claims set state='Declined' where id=cid;
    elsif act='return' and claim.state='Approved' and report.status='Reserved' then
      update campusfind.claims set state='Returned',pickup=null where id=cid;
      update campusfind.claims set state='Closed' where item=iid and state='Pending';
      update campusfind.items set status='Returned',returned=stamp where id=iid;
    else raise sqlstate 'PT409' using message='This action is no longer available.'; end if;
  else raise sqlstate 'PT400' using message='Unknown action.'; end if;
  return data;
exception when unique_violation then
  raise sqlstate 'PT409' using message='Username or request already in use.';
end
$api$;
revoke all on function public.campusfind_api(text,jsonb) from public, authenticated, service_role;
grant execute on function public.campusfind_api(text,jsonb) to anon;
grant create on schema public to campusfind_backend;
alter function public.campusfind_api(text,jsonb) owner to campusfind_backend;
revoke create on schema public from campusfind_backend;
notify pgrst, 'reload schema';
