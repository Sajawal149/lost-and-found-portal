-- Nullable for pre-existing accounts and compatibility with earlier deployments.
alter table campus_preview.users add column recovery_digest text
  check (recovery_digest ~ '^[0-9a-f]{64}$');

create or replace function public.campus_preview_api(op text, p jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog
as $api$
declare
  secret text := current_setting('request.headers',true)::jsonb->>'x-campus-key';
  can_write boolean;
  is_admin boolean;
  new_guest boolean := false;
  uid bigint;
  uname text;
  stamp bigint := floor(extract(epoch from statement_timestamp()) * 1000);
  iid bigint;
  cid bigint;
  report campus_preview.items%rowtype;
  claim campus_preview.claims%rowtype;
  data jsonb;
  act text := p->>'action';
begin
  select writable into can_write from campus_preview.config
    where key_digest = encode(sha256(convert_to(secret,'UTF8')),'hex');
  if can_write is null then raise sqlstate 'PT403' using message='Access denied'; end if;
  if not can_write and op not in ('portal','photo') then
    raise sqlstate 'PT503' using message='Updates are temporarily paused.';
  end if;
  select u.id,u.username into uid,uname from campus_preview.sessions s
    join campus_preview.users u on u.id=s.user_id where s.token=p->>'token' and s.expires>stamp;
  is_admin := uname is not null and exists(select 1 from campus_preview.moderators where user_id=uid);
  if op='portal' then
    with events as (
      select created as t,type as event from campus_preview.items where status<>'Withdrawn' and moderation='Approved'
      union all select returned,'Returned' from campus_preview.items where status='Returned' and moderation='Approved'
    ), counts as (
      select to_char(to_timestamp(t/1000.0) at time zone 'UTC','YYYY-MM') as month,
        count(*) filter(where event='Lost') as lost,
        count(*) filter(where event='Found') as found,
        count(*) filter(where event='Returned') as returned
      from events group by 1
    ), listings as (
      select id,type,title,category,location,day,description,created,status,returned,moderation,
        coalesce(owner=uid,false)::int as mine, case when owner=uid then feature end as feature,
        (photo is not null)::int as photo, exists(select 1 from campus_preview.saved s
          where s.user_id=uid and s.item=i.id)::int as saved
      from campus_preview.items i where (returned is null and moderation='Approved') or owner=uid
    ), requests as (
      select c.id,c.item,c.proof,c.state,c.pickup,case when i.moderation='Approved' or i.owner=uid then i.title else 'Removed listing' end as title,i.type,(i.owner=uid)::int as incoming,
        case when i.owner=uid then c.name else i.name end as name,
        case when c.state='Approved' then case when i.owner=uid then c.email else i.email end end as email
      from campus_preview.claims c join campus_preview.items i on i.id=c.item
      where i.owner=uid or c.user_id=uid
    )
    select jsonb_build_object('now',stamp,'demo',false,'username',uname,'admin',is_admin,
      'hasRecovery',exists(select 1 from campus_preview.users where id=uid and recovery_digest is not null),
      'queue',case when is_admin then coalesce((select jsonb_agg(x order by created desc,id desc)
        from (select id,type,title,category,location,day,description,created,status,moderation,
          (photo is not null)::int as photo from campus_preview.items where returned is null) x),'[]') else '[]'::jsonb end,
      'stats',coalesce((select jsonb_agg(x order by month desc) from counts x),'[]'),
      'items',coalesce((select jsonb_agg(x order by created desc,id desc) from listings x),'[]'),
      'claims',coalesce((select jsonb_agg(x order by id desc) from requests x),'[]'))
      into data;
    return data;
  elsif op='photo' then
    select jsonb_build_object('photo',encode(photo,'base64')) into data
      from campus_preview.items where id=(p->>'id')::bigint and returned is null and photo is not null
        and (moderation='Approved' or owner=uid or is_admin);
    if not found then raise sqlstate 'PT404' using message='Photo unavailable.'; end if;
    return data;
  elsif op='credentials' then
    select jsonb_build_object('salt',salt,'hash',encode(hash,'hex')) into data
      from campus_preview.users where username=p->>'username';
    return coalesce(data,'{}');
  elsif op='rotate' then
    -- Confirm both session ownership and the current password after scrypt.
    update campus_preview.users set recovery_digest=p->>'newDigest'
      where id=uid and username=p->>'username' and hash=decode(p->>'hash','hex')
        and p->>'newDigest' is not null;
    if not found then raise sqlstate 'PT401' using message='Please sign in again.'; end if;
    return '{}';
  elsif op='reset' then
    -- A single conditional write consumes the code even with concurrent requests.
    update campus_preview.users set salt=p->>'salt',hash=decode(p->>'hash','hex'),
      recovery_digest=p->>'newDigest'
      where username=p->>'username' and recovery_digest=p->>'codeDigest'
        and p->>'newDigest' is not null
      returning id into uid;
    if not found then raise sqlstate 'PT400' using message='Invalid username or recovery code.'; end if;
    delete from campus_preview.sessions where user_id=uid;
    return '{}';
  elsif op='logout' then
    delete from campus_preview.sessions where token=p->>'token';
    return '{}';
  end if;

  if op='login' then
    select id into uid from campus_preview.users where username=p->>'username'
      and hash=decode(p->>'hash','hex') for update;
    if not found then raise sqlstate 'PT401' using message='Invalid login.'; end if;
  elsif uid is null and op in ('register','items','save','claims') then
    insert into campus_preview.users default values returning id into uid;
    uname := null;
    new_guest := true;
  end if;
  if uid is null then raise sqlstate 'PT403' using message='Session unavailable.'; end if;
  if op='register' then
    update campus_preview.users set username=p->>'username',salt=p->>'salt',hash=decode(p->>'hash','hex'),
      recovery_digest=p->>'newDigest'
      where id=uid and username is null;
    if not found then raise sqlstate 'PT409' using message='Sign out first.'; end if;
  end if;
  -- Never recreate an existing session that was revoked during this request.
  if op in ('register','login') or new_guest then
    delete from campus_preview.sessions where token=p->>'token' or expires<=stamp;
    insert into campus_preview.sessions(token,user_id,expires) values(p->>'nextToken',uid,stamp+7776000000);
    data := '{"rotated":true}';
  else
    data := '{}';
  end if;
  if op in ('register','login') then return data; end if;
  if op='items' then
    insert into campus_preview.items(owner,type,title,category,location,day,description,feature,name,email,photo,created)
      values(uid,p->>'type',p->>'title',p->>'category',p->>'location',(p->>'day')::date,
        p->>'description',p->>'feature',p->>'name',p->>'email',decode(p->>'photo','base64'),stamp)
      returning id into iid;
    return data || jsonb_build_object('id',iid);
  end if;
  iid := (p->>'id')::bigint;
  if op='review' then
    cid := iid;
    select item into iid from campus_preview.claims where id=cid;
  end if;
  -- Every state change locks the parent first, then reads the latest claim.
  select * into report from campus_preview.items where id=iid for update;
  if not found then raise sqlstate 'PT404' using message='Report missing.'; end if;
  if op='moderate' then
    if not is_admin then raise sqlstate 'PT403' using message='Admin access required.'; end if;
    if report.returned is not null or report.moderation is distinct from (p->>'expected')
       or act is null or act not in ('approve','decline') then
      raise sqlstate 'PT409' using message='Listing changed. Refresh and try again.';
    end if;
    if act='decline' then
      update campus_preview.claims set state='Closed',pickup=null
        where item=iid and state in ('Approved','Pending');
    end if;
    update campus_preview.items set
      moderation=case when act='approve' then 'Approved' else 'Declined' end,
      status=case when act='decline' then 'Open' else status end,
      reviewed_by=uid, reviewed_at=stamp where id=iid;
    return '{}';
  end if;
  if op in ('save','claims','review') and report.moderation<>'Approved' then
    raise sqlstate 'PT404' using message='Report missing.';
  end if;
  if op='save' then
    if (p->>'saved')::boolean then
      insert into campus_preview.saved values(uid,iid) on conflict do nothing;
    else delete from campus_preview.saved where user_id=uid and item=iid; end if;
  elsif op='claims' then
    if report.status<>'Open' then raise sqlstate 'PT409' using message='This item is unavailable.'; end if;
    if report.owner=uid then raise sqlstate 'PT400' using message='You posted this item.'; end if;
    insert into campus_preview.claims(item,user_id,name,email,proof)
      values(iid,uid,p->>'name',p->>'email',p->>'proof');
  elsif op='withdraw' then
    if report.owner<>uid or report.status<>'Open' then
      raise sqlstate 'PT403' using message='Only the reporter can withdraw an open listing.';
    end if;
    update campus_preview.items set status='Withdrawn',photo=null,returned=stamp where id=iid;
    update campus_preview.claims set state='Closed' where item=iid and state='Pending';
  elsif op='review' then
    select * into strict claim from campus_preview.claims where id=cid for update;
    if report.owner<>uid and (claim.user_id<>uid or act is distinct from 'cancel') then
      raise sqlstate 'PT403' using message='Request unavailable.';
    end if;
    if act='cancel' and claim.state in ('Pending','Approved') then
      update campus_preview.claims set state='Cancelled',pickup=null where id=cid;
      if claim.state='Approved' then update campus_preview.items set status='Open' where id=iid; end if;
    elsif act='approve' and claim.state='Pending' and report.status='Open' then
      update campus_preview.claims set state='Approved',pickup=p->>'pickup' where id=cid;
      update campus_preview.items set status='Reserved' where id=iid;
    elsif act='decline' and claim.state='Pending' then
      update campus_preview.claims set state='Declined' where id=cid;
    elsif act='return' and claim.state='Approved' and report.status='Reserved' then
      update campus_preview.claims set state='Returned',pickup=null where id=cid;
      update campus_preview.claims set state='Closed' where item=iid and state='Pending';
      update campus_preview.items set status='Returned',returned=stamp where id=iid;
    else raise sqlstate 'PT409' using message='This action is no longer available.'; end if;
  else raise sqlstate 'PT400' using message='Unknown action.'; end if;
  return data;
exception when unique_violation then
  raise sqlstate 'PT409' using message='Username or request already in use.';
end
$api$;
notify pgrst, 'reload schema';
