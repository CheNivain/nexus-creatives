-- Issued documents, line items and a manually reconciled LKR ledger.
-- Amounts are exact NUMERIC. Discount (LKR) precedes percentage tax.
create table quotations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  request_id uuid not null,
  number text not null,
  discount numeric(12,2) not null default 0 check (discount >= 0),
  tax numeric(5,2) not null default 0 check (tax between 0 and 100),
  due_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (business_id, number),
  unique (business_id, id),
  unique (business_id, request_id, id),
  foreign key (business_id, request_id) references requests (business_id, id)
);

create table quotation_items (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  quotation_id uuid not null,
  description text not null check (length(trim(description)) > 0),
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  foreign key (business_id, quotation_id) references quotations (business_id, id)
);

create table invoices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  request_id uuid not null,
  quotation_id uuid,
  number text not null,
  discount numeric(12,2) not null default 0 check (discount >= 0),
  tax numeric(5,2) not null default 0 check (tax between 0 and 100),
  due_date date not null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  unique (business_id, number),
  unique (business_id, id),
  unique (business_id, quotation_id),
  foreign key (business_id, request_id) references requests (business_id, id),
  foreign key (business_id, request_id, quotation_id)
    references quotations (business_id, request_id, id)
);

create table invoice_items (
  id bigint generated always as identity primary key,
  business_id uuid not null,
  invoice_id uuid not null,
  description text not null check (length(trim(description)) > 0),
  quantity integer not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  foreign key (business_id, invoice_id) references invoices (business_id, id)
);

create table payments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  invoice_id uuid not null,
  amount numeric(12,2) not null check (amount > 0),
  method text not null check (method in ('cash', 'transfer', 'card', 'other')),
  reference text not null default '',
  paid_at date not null,
  receipt_id uuid unique,
  created_at timestamptz not null default now(),
  verified_at timestamptz,
  verified_by uuid references profiles (id),
  rejected_at timestamptz,
  rejected_by uuid references profiles (id),
  check ((verified_at is null) = (verified_by is null)),
  check ((rejected_at is null) = (rejected_by is null)),
  check (verified_at is null or rejected_at is null),
  foreign key (business_id, invoice_id) references invoices (business_id, id),
  foreign key (business_id, receipt_id) references files (business_id, id)
);

create index quotation_items_parent on quotation_items (business_id, quotation_id);
create index invoice_items_parent on invoice_items (business_id, invoice_id);
create index invoices_request on invoices (business_id, request_id);
create index payments_invoice on payments (business_id, invoice_id);
create index payments_reconciled on payments (business_id, paid_at) where verified_at is not null;
create index quotations_time on quotations (business_id, created_at desc);
create index invoices_time on invoices (business_id, created_at desc);
create index payments_time on payments (business_id, created_at desc);

create view quotation_totals with (security_invoker=true) as
select q.*,
  round((s.subtotal - q.discount) * (1 + q.tax / 100), 2) as total,
  i.id as converted_to
from quotations q
join lateral (
  select sum(quantity * unit_price) as subtotal from quotation_items
  where quotation_id=q.id and business_id=q.business_id
) s on true
left join invoices i on i.business_id=q.business_id and i.quotation_id=q.id;

create view invoice_totals with (security_invoker=true) as
select i.*, s.total, p.paid, p.pending, s.total - p.paid as outstanding
from invoices i
join lateral (
  select round((sum(quantity * unit_price) - i.discount) * (1 + i.tax / 100), 2) as total
  from invoice_items where invoice_id=i.id and business_id=i.business_id
) s on true
join lateral (
  select coalesce(sum(amount) filter (where verified_at is not null), 0) as paid,
    coalesce(sum(amount) filter (where verified_at is null and rejected_at is null), 0) as pending
  from payments where invoice_id=i.id and business_id=i.business_id
) p on true;

-- Pending entries reserve the balance to stop duplicate collection while
-- receipts are reviewed. Lock the invoice to serialize concurrent payments.
create function guard_payment() returns trigger
language plpgsql set search_path = public, pg_temp as $$
declare available numeric;
begin
  if tg_op = 'INSERT' then
    perform 1 from invoices where business_id=new.business_id and id=new.invoice_id for update;
    select outstanding - pending into available from invoice_totals
      where business_id=new.business_id and id=new.invoice_id;
    if available is null or new.amount > available then
      raise exception 'Payment exceeds the available invoice balance';
    end if;
  elsif old.verified_at is not null or old.rejected_at is not null or
        (new.id, new.business_id, new.invoice_id, new.amount, new.receipt_id, new.created_at,
          new.reference, new.paid_at, new.method) is distinct from
        (old.id, old.business_id, old.invoice_id, old.amount, old.receipt_id, old.created_at,
          old.reference, old.paid_at, old.method) then
    raise exception 'Cannot change recorded payment details or a final decision';
  end if;
  if coalesce(new.verified_by, new.rejected_by) is not null and not exists (
    select from members where business_id=new.business_id and role='owner'
      and user_id=coalesce(new.verified_by, new.rejected_by)
  ) then
    raise exception 'Only this business owner can review payments';
  end if;
  return new;
end $$;
create trigger payment_guard before insert or update on payments
  for each row execute function guard_payment();

-- Server-only access via role-checked handlers. Never expose document totals
-- or the source records to direct PostgREST clients, including signed-in staff.
alter table quotations enable row level security;
alter table quotation_items enable row level security;
alter table invoices enable row level security;
alter table invoice_items enable row level security;
alter table payments enable row level security;
revoke all on quotations, quotation_items, invoices, invoice_items, payments,
  quotation_totals, invoice_totals from public;
revoke all on function guard_payment() from public;
do $$ declare r text;
begin
  for r in select rolname from pg_roles where rolname in ('anon','authenticated') loop
    execute format('revoke all on quotations, quotation_items, invoices, invoice_items,
      payments, quotation_totals, invoice_totals from %I', r);
  end loop;
end $$;
