-- Each intended recipient is notified only once for any particular due date.
-- The request and its tenant must match, even if reminders run concurrently.
create table deadline_reminders (
  business_id uuid not null,
  request_id uuid not null,
  user_id uuid not null references profiles,
  due_date date not null,
  sent_at timestamptz not null default now(),
  primary key (business_id,request_id,user_id,due_date),
  foreign key (business_id,request_id) references requests(business_id,id)
);
alter table deadline_reminders enable row level security;
revoke all on deadline_reminders from public;
create index request_deadlines on requests(due_date,business_id)
  where status not in ('ready','delivery','completed','cancelled');
create index session_expiry on sessions(expires_at);
create index rate_limit_expiry on public_limits(expires_at);
create index queue_due on email_outbox(next_attempt) where attempts<8;
