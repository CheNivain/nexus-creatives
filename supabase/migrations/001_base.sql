-- Only the trusted Next.js server has database access. The Supabase Data API
-- and its anonymous/authenticated roles are denied by default on every table.
create table profiles (
 id uuid primary key default gen_random_uuid(), email text not null unique check(email=lower(email)),
 name text not null, phone text not null default '', platform_admin bool not null default false,
 disabled bool not null default false, created_at timestamptz not null default now()
);
create table plans (
 id text primary key, name text not null, price int not null check(price>=0),
 staff_limit int not null check(staff_limit>0), request_limit int not null check(request_limit>0),
 storage_limit bigint not null check(storage_limit>0)
);
insert into plans values ('starter','Starter',1990,2,50,2147483648),('professional','Professional',4990,10,300,21474836480),('business','Business',9990,25,1000,53687091200);
create table platform_settings (
 id int primary key default 1 check(id=1), trial_days int not null default 14 check(trial_days>=0),
 auto_approve bool not null default true, max_file_mb int not null default 20 check(max_file_mb between 1 and 25)
);
insert into platform_settings default values;
create table businesses (
 id uuid primary key default gen_random_uuid(), name text not null,
 slug text not null unique check(slug ~ '^[a-z0-9][a-z0-9-]*$'),
 description text not null default '', address text not null default '', phone text not null default '',
 whatsapp text not null default '', email text not null default '', website text not null default '',
 color text not null default '#6046e8' check(color ~ '^#[a-fA-F0-9]{6}$'), logo_id uuid,
 services text[] not null default '{}', hours text not null default '', plan_id text not null default 'professional' references plans,
 status text not null default 'trial' check(status in ('trial','active','suspended','pending')),
 trial_ends_at timestamptz not null default now()+interval '14 days',
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(), settings jsonb not null default '{}'
);
create table members (
 business_id uuid not null references businesses, user_id uuid not null references profiles,
 role text not null check(role in ('owner','designer','production')), created_at timestamptz not null default now(),
 primary key(business_id,user_id)
);
create index member_access on members(user_id);
create table customers (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references businesses,
 user_id uuid references profiles, name text not null, email text not null check(email=lower(email)), phone text not null default '',
 company text not null default '', created_at timestamptz not null default now(), unique(business_id,email), unique(business_id,id)
);
create index customer_access on customers(user_id);
create table files (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references businesses, name text not null, mime text not null,
 size int not null check(size>0), checksum text not null, created_at timestamptz not null default now(), unique(business_id,id)
);
alter table businesses add foreign key(id,logo_id) references files(business_id,id);
create table invitations (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references businesses, email text not null,
 role text not null check(role in ('owner','designer','production')), token_hash text not null unique, expires_at timestamptz not null,
 created_at timestamptz not null default now()
);
create index invitation_list on invitations(business_id,email);
create table notifications (
 id uuid primary key default gen_random_uuid(),business_id uuid not null references businesses, user_id uuid not null references profiles,
 request_id uuid, title text not null, body text not null, href text not null, read_at timestamptz, created_at timestamptz not null default now()
);
create index inbox on notifications(user_id,business_id,created_at desc);
create table audit_logs (
 id uuid primary key default gen_random_uuid(),business_id uuid references businesses,user_id uuid references profiles,
 action text not null, details jsonb not null default '{}', created_at timestamptz not null default now()
);
create index audit_time on audit_logs(created_at desc);
create table email_outbox (
 id uuid primary key default gen_random_uuid(), payload text not null, attempts int not null default 0,
 next_attempt timestamptz not null default now(), created_at timestamptz not null default clock_timestamp()
);
create table sessions (
 token_hash text primary key, user_id uuid not null references profiles, expires_at timestamptz not null
);
create index session_owner on sessions(user_id);
create table public_limits (key text primary key, hits int not null, expires_at timestamptz not null);
create table local_credentials (user_id uuid primary key references profiles, password_hash text not null);
create table local_resets (token_hash text primary key,user_id uuid not null references profiles,expires_at timestamptz not null);
do $$
declare t text;
begin
 foreach t in array array['profiles','plans','platform_settings','businesses','members','customers','files','invitations',
 'notifications','audit_logs','email_outbox','sessions','public_limits','local_credentials','local_resets'] loop
 execute format('alter table %I enable row level security',t);
 execute format('revoke all on %I from public',t);
 end loop;
 if to_regclass('storage.buckets') is not null then
   insert into storage.buckets(id,name,public) values('artwork','artwork',false) on conflict(id) do update set public=false;
 end if;
end $$;
