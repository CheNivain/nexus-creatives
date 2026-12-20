-- Server-only transactional workflow. Anonymous and authenticated PostgREST
-- clients have no direct table access. Every child FK includes the tenant.
create sequence request_reference_seq;
create table requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses,
  customer_id uuid not null,
  reference text not null default (
    'NC-' || to_char(timezone('Asia/Colombo', now()), 'YYYY') || '-' ||
    to_char(nextval('request_reference_seq'), 'FM9999999999999990000')
  ),
  title text not null, category text not null, brief text not null,
  specs jsonb not null check (jsonb_typeof(specs)='object'
    and specs ? 'fulfilment' and specs->>'fulfilment' in ('collection','delivery')),
  due_date date,
  priority text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  designer_id uuid references profiles,
  status text not null default 'new' check (status in (
    'new','review','awaiting_info','quotation','assigned','designing','pending','changes','approved',
    'production','ready','delivery','completed','cancelled'
  )),
  revision int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id,id), unique (business_id,reference),
  foreign key (business_id,customer_id) references customers(business_id,id)
);
create index request_queue on requests(business_id,status,created_at desc);
create index request_workload on requests(business_id,designer_id,due_date);
create index request_customer on requests(business_id,customer_id);
create index request_month on requests(business_id,created_at desc);
alter table notifications add constraint notification_request
  foreign key (business_id,request_id) references requests(business_id,id);

create table request_attachments (
  business_id uuid not null, request_id uuid not null, file_id uuid not null,
  primary key (business_id,request_id,file_id),
  foreign key (business_id,request_id) references requests(business_id,id),
  foreign key (business_id,file_id) references files(business_id,id)
);
create table artwork_versions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null, request_id uuid not null,
  file_id uuid not null unique, designer_id uuid not null references profiles,
  number int not null check (number > 0), message text not null default '',
  specs jsonb not null,
  created_at timestamptz not null default now(),
  unique (business_id,request_id,id), unique (business_id,request_id,number),
  foreign key (business_id,request_id) references requests(business_id,id),
  foreign key (business_id,file_id) references files(business_id,id)
);
create table guest_access_tokens (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null, request_id uuid not null,
  token_hash text not null unique, verified boolean not null default false,
  expires_at timestamptz not null, revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id,request_id,id),
  foreign key (business_id,request_id) references requests(business_id,id)
);
create index token_expiry on guest_access_tokens(expires_at);
create table approvals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null, request_id uuid not null,
  version_id uuid not null unique, file_id uuid not null,
  checksum text not null, specs jsonb not null,
  customer_email text not null, customer_name text not null, statement text not null,
  actor_id uuid references profiles, token_id uuid,
  created_at timestamptz not null default now(),
  check (num_nonnulls(actor_id, token_id)=1),
  check (statement='I have reviewed the artwork, spelling, dimensions, design and production specifications. I approve this exact version for production.'),
  unique (business_id,request_id,id),
  foreign key (business_id,request_id,version_id) references artwork_versions(business_id,request_id,id),
  foreign key (business_id,file_id) references files(business_id,id),
  foreign key (business_id,request_id,token_id) references guest_access_tokens(business_id,request_id,id)
);
create table production_jobs (
  business_id uuid not null, request_id uuid not null,
  approval_id uuid not null, status text not null check (status in ('production','ready','delivery','completed')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (business_id,request_id),
  foreign key (business_id,request_id,approval_id) references approvals(business_id,request_id,id)
);
create table request_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null, request_id uuid not null,
  actor_id uuid references profiles, actor_name text not null,
  kind text not null check (kind in ('status','comment','revision','artwork','approval','assignment','specs','clarification','quote','created','priority')),
  message text not null, status text not null, version_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  foreign key (business_id,request_id) references requests(business_id,id),
  foreign key (business_id,request_id,version_id) references artwork_versions(business_id,request_id,id)
);
create index event_timeline on request_events(business_id,request_id,created_at);
create index activity_stream on request_events(business_id,created_at desc);

-- Defense in depth: even a mistaken write from the trusted application role
-- has to respect the state graph and exact version, file and specification.
create function enforce_request_state() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare latest uuid;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'new' or new.designer_id is not null then
      raise exception 'New requests must start unassigned';
    end if;
    return new;
  end if;
  if (new.id,new.business_id,new.customer_id,new.reference,new.title,new.category,new.brief,new.created_at)
      is distinct from (old.id,old.business_id,old.customer_id,old.reference,old.title,old.category,old.brief,old.created_at) then
    raise exception 'Cannot edit request identity or original brief';
  end if;
  if old.status in ('cancelled','completed') then raise exception 'Request closed'; end if;
  if new.designer_id is distinct from old.designer_id and (
    new.status <> 'assigned' or not exists (
      select 1 from members m join profiles p on p.id=m.user_id
      where m.business_id=new.business_id and m.user_id=new.designer_id and m.role='designer' and not p.disabled
    )
  ) then raise exception 'Invalid designer assignment'; end if;
  if new.status='assigned' and new.designer_id is null then raise exception 'Assign a designer'; end if;
  if new.specs is distinct from old.specs and (
    old.status in ('production','ready','delivery')
    or (old.status in ('pending','approved') and new.status <> 'changes')
  ) then raise exception 'Specification change requires new artwork and approval'; end if;
  if new.status <> old.status then
    if not (case old.status
      when 'new' then new.status in ('review','cancelled')
      when 'review' then new.status in ('awaiting_info','quotation','assigned','cancelled')
      when 'awaiting_info' then new.status in ('review','quotation','cancelled')
      when 'quotation' then new.status in ('awaiting_info','assigned','cancelled')
      when 'assigned' then new.status in ('awaiting_info','designing','cancelled')
      when 'designing' then new.status in ('assigned','pending','cancelled')
      when 'pending' then new.status in ('changes','approved','cancelled')
      when 'changes' then new.status in ('assigned','designing','pending','cancelled')
      when 'approved' then new.status in ('production','changes','cancelled')
      when 'production' then new.status=case new.specs->>'fulfilment' when 'delivery' then 'delivery' else 'ready' end
      when 'ready' then new.status='completed'
      when 'delivery' then new.status='completed'
      else false end) then
      raise exception 'Invalid workflow transition from % to %', old.status,new.status;
    end if;
    if new.status in ('pending','approved','production','ready','delivery','completed') then
      select v.id into latest from artwork_versions v
        where v.business_id=new.business_id and v.request_id=new.id order by v.number desc limit 1;
      if latest is null or not exists (select 1 from artwork_versions where id=latest and specs=new.specs)
        then raise exception 'Missing current proof'; end if;
      if new.status='pending' then
        if pg_trigger_depth() < 2 or exists (select 1 from approvals where version_id=latest)
          then raise exception 'Submit a new artwork version'; end if;
      elsif not exists (
        select 1 from approvals a join files f on f.id=a.file_id
        where a.version_id=latest and a.specs=new.specs and f.checksum=a.checksum
      ) then raise exception 'Latest artwork must have customer approval'; end if;
    end if;
  end if;
  new.revision := old.revision+1;
  if new.updated_at is not distinct from old.updated_at then new.updated_at := now(); end if;
  return new;
end $$;
create trigger enforce_request before insert or update on requests
  for each row execute function enforce_request_state();

create function validate_version() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare req requests%rowtype;
begin
  select * into strict req from requests where id=new.request_id and business_id=new.business_id for update;
  if req.status not in ('designing','changes') or new.designer_id is distinct from req.designer_id
    or new.specs is distinct from req.specs
    or not exists (select 1 from members m join profiles p on m.user_id=p.id
      where m.user_id=new.designer_id and m.role='designer' and m.business_id=new.business_id and not p.disabled)
    or new.number <> (select coalesce(max(number),0)+1 from artwork_versions
      where request_id=req.id and business_id=req.business_id) then
    raise exception 'Invalid artwork version';
  end if;
  return new;
end $$;
create trigger check_version before insert on artwork_versions for each row execute function validate_version();

create function validate_approval() returns trigger
language plpgsql set search_path=public,pg_temp as $$
declare req requests%rowtype; version artwork_versions%rowtype;
begin
  select * into strict req from requests where id=new.request_id and business_id=new.business_id for update;
  select * into strict version from artwork_versions
    where business_id=req.business_id and request_id=req.id order by number desc limit 1;
  if req.status <> 'pending' or version.id <> new.version_id or version.file_id <> new.file_id
    or version.specs is distinct from new.specs or req.specs is distinct from new.specs
    or not exists (select 1 from files where id=new.file_id and checksum=new.checksum)
    then raise exception 'Proof superseded or invalid'; end if;
  if not exists (select 1 from customers where id=req.customer_id and business_id=req.business_id and email=new.customer_email)
    or exists (select 1 from members m join profiles p on m.user_id=p.id
      where p.email=new.customer_email and m.business_id=req.business_id)
    or (new.actor_id is not null and not exists (
      select 1 from profiles where id=new.actor_id and email=new.customer_email and not disabled and not platform_admin))
    or (new.token_id is not null and not exists (
      select 1 from guest_access_tokens where id=new.token_id and request_id=req.id and business_id=req.business_id
        and verified and revoked_at is null and expires_at>clock_timestamp()))
    then raise exception 'Verified customer required'; end if;
  return new;
end $$;
create trigger check_approval before insert on approvals for each row execute function validate_approval();

create function apply_proof_status() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  update requests set status=case tg_table_name when 'artwork_versions' then 'pending' else 'approved' end, updated_at=new.created_at
    where business_id=new.business_id and id=new.request_id;
  return new;
end $$;
create trigger version_submitted after insert on artwork_versions for each row execute function apply_proof_status();
create trigger customer_approved after insert on approvals for each row execute function apply_proof_status();

create function synchronize_production() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if new.status='production' then
    insert into production_jobs(business_id,request_id,approval_id,status,created_at,updated_at)
      select new.business_id,new.id,a.id,new.status,new.updated_at,new.updated_at from approvals a join artwork_versions v on a.version_id=v.id
      where a.business_id=new.business_id and a.request_id=new.id order by v.number desc limit 1;
  elsif new.status in ('ready','delivery','completed') then
    update production_jobs set status=new.status,updated_at=new.updated_at
      where business_id=new.business_id and request_id=new.id;
  end if;
  return new;
end $$;
create trigger sync_production after update of status on requests
  for each row when (old.status is distinct from new.status) execute function synchronize_production();

create function guard_production() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
  if pg_trigger_depth()<2 or tg_op='DELETE' or not exists (
    select 1 from requests r join artwork_versions v on r.id=v.request_id
      join approvals a on a.version_id=v.id
      join files f on f.id=a.file_id
    where r.id=new.request_id and r.business_id=new.business_id and r.status=new.status
      and a.id=new.approval_id and a.specs=r.specs and f.checksum=a.checksum
      and v.number=(select max(number) from artwork_versions where business_id=r.business_id and request_id=r.id)
  ) then raise exception 'Production is controlled by the approved request'; end if;
  return new;
end $$;
create trigger guard_job before insert or update or delete on production_jobs
  for each row execute function guard_production();

create function immutable_proof_data() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  raise exception 'Immutable proof record';
end $$;
create trigger immutable_artwork before update or delete on artwork_versions for each row execute function immutable_proof_data();
create trigger immutable_approval before update or delete on approvals for each row execute function immutable_proof_data();
create trigger immutable_event before update or delete on request_events for each row execute function immutable_proof_data();

alter table requests enable row level security;
alter table request_attachments enable row level security;
alter table artwork_versions enable row level security;
alter table approvals enable row level security;
alter table guest_access_tokens enable row level security;
alter table production_jobs enable row level security;
alter table request_events enable row level security;
revoke all on table requests,request_attachments,artwork_versions,approvals,guest_access_tokens,production_jobs,request_events from public;
revoke all on sequence request_reference_seq from public;
