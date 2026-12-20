# Database guide

> This is reference documentation for the PostgreSQL edition. The active hosted pilot uses [Cloudflare and Netlify](cloudflare.md).

The schema targets PostgreSQL with `gen_random_uuid()`, JSONB and security-invoker views. The development launcher uses PostgreSQL 17. The [migration files](../supabase/migrations) define the exact columns, defaults, indexes, checks and triggers.

## Migration process

Run migrations from the repository root. Local development runs them automatically. For a separate database see [Supabase configuration](supabase.md). The runner in [scripts/migrate.ts](../scripts/migrate.ts) takes a transaction-scoped advisory lock, checks `nexus_migrations`, applies unapplied SQL files in lexical order and records their filenames in the same transaction. A failed migration rolls the batch back. Restarting the runner skips filenames already committed.

| Migration | What it establishes |
| --- | --- |
| [001_base](../supabase/migrations/001_base.sql) | Identities, tenancy, billing plans, platform settings, private storage bucket when the Storage schema exists, inbox and session tables |
| [002_workflow](../supabase/migrations/002_workflow.sql) | Request references, proof and approval records, state graph, production synchronization, immutability and event indexes |
| [003_finance](../supabase/migrations/003_finance.sql) | Quotations, invoices, payments, totals views and balance checks |
| [004_limits](../supabase/migrations/004_limits.sql) | Seat, storage and monthly request quotas plus audit immutability |
| [005_files](../supabase/migrations/005_files.sql) | Guard against updating stored file metadata |
| [006_reminders](../supabase/migrations/006_reminders.sql) | Deadline reminder claims, expiry and delivery indexes |

For the next change, add a new, higher-numbered SQL file. Changing an applied file leaves existing databases unchanged. Rehearse upgrades and restore on a disposable copy. Keep concurrent index builds and other statements that cannot run inside a transaction outside this runner.

## Relationships

The diagram shows the principal ownership chain. Every request belongs to exactly one business and customer. Some relationships have additional composite keys omitted for readability.

```mermaid
erDiagram
  plans ||--o{ businesses : limits
  businesses ||--o{ members : employs
  profiles ||--o{ members : joins
  businesses ||--o{ customers : serves
  profiles o|--o{ customers : identifies
  customers ||--o{ requests : places
  businesses ||--o{ files : stores
  requests ||--o{ request_attachments : includes
  files ||--o{ request_attachments : supplies
  requests ||--o{ request_events : records
  requests ||--o{ guest_access_tokens : scopes
  requests ||--o{ artwork_versions : tracks
  files ||--o| artwork_versions : contains
  artwork_versions ||--o| approvals : receives
  approvals ||--o| production_jobs : authorizes
  requests ||--o| production_jobs : enters
  requests ||--o{ quotations : prices
  quotations ||--o{ quotation_items : itemizes
  quotations o|--o| invoices : converts
  requests ||--o{ invoices : bills
  invoices ||--o{ invoice_items : itemizes
  invoices ||--o{ payments : settles
```

### Identity, tenancy and configuration

- `profiles` has a unique lowercase email. Hosted sign-in uses the Supabase Auth UUID as the profile key. Local accounts use random UUIDs. Roles live in `members` keyed by business and user. Platform access uses a separate profile flag.
- `businesses` has the unique public slug, branding, contact details, hours, service labels, settings, plan, subscription status and trial end time. The optional logo references a file in that business. Service labels use a text array. Request categories preserve the label at intake.
- `customers` deduplicates email within one business. An optional profile reference associates an account with its customer history. A staff member's personal view and business context require separate authorization.
- `invitations` records the workspace, invited email, role, unique token digest and expiry. Accepting an invitation consumes the row in the membership transaction.
- `plans` defines commercial limits. `platform_settings` has one row with ID 1 and controls trial length, automatic onboarding approval and maximum file size.

### Request, proof and evidence

- `requests` stores the original brief, customer, category, specifications, priority, deadline, current designer, status and optimistic revision counter. A global sequence produces human-readable references with the Colombo calendar year. Numbers may have gaps and continue across years. Use UUIDs and tenant authorization for lookups.
- `request_attachments` joins original customer uploads to the job. `files` stores the original name, detected or validated media type, size and SHA-256 digest. Contents live outside the database.
- `artwork_versions` stores an increasing number per request, unique file ID, designer, message, version date and exact specification snapshot. No version can replace another.
- `request_events` is the chronological timeline. It includes original submission, assignments, priority changes, comments, revision requests, pricing events, approvals, production updates and related version IDs. The actor name is captured at the time of the event.
- `guest_access_tokens` contains a unique digest, request ID, verification flag, expiry and optional revocation time. An approval references either the customer's account or a verified guest token.
- `approvals` contains a single consent per version. It snapshots the customer's name and email, timestamp, exact statement, version, file, checksum and specifications. A request can retain several historical approvals.
- `production_jobs` has at most one row for each business and request. A trigger attaches the approved proof and synchronizes production, ready, delivery and completion. The application updates the request and lets PostgreSQL maintain this row.

Foreign keys such as `(business_id, request_id, version_id)` prevent mixed-tenant references even if a caller supplies a valid UUID from another order. The application and triggers check designer membership separately because users can belong to more than one company. Removing a member preserves historical authorship. Indexes cover queue status, due dates by designer, customer history, request creation month, version order, event streams and token expiry.

### Messaging and system records

`notifications` holds user-specific inbox items with optional request IDs and read times. The `deadline_reminders` primary key covers business, request, user and due date. Concurrent runs cannot queue duplicates for that combination. `email_outbox` stores encrypted delivery payloads, attempts and retry times. `audit_logs` records actor, action, optional business, timestamp and details. Database triggers reject ordinary updates and deletes on audit, artwork version, approval and request event rows.

`sessions` stores digests and session expiration. `public_limits` tracks rate-limit windows. `local_credentials` and `local_resets` support development authentication only. Production migrations create those tables but the normal hosted flow never seeds demo accounts.

## Financial calculations

`quotations` and `invoices` each have their own ordered items and due dates. The optional invoice-to-quotation relationship includes the business and request IDs, and a quotation can be converted once. `payments` records each payment against an invoice, with method, date, optional reference and receipt file. Review timestamps and reviewer IDs distinguish pending, verified and rejected entries.

- Both totals views compute `round((sum(quantity × unit_price) − discount) × (1 + tax / 100), 2)`. Discount is an LKR amount. Tax is a percentage.
- `invoice_totals.outstanding` equals the invoice total less verified payments. The amount still available to record is outstanding less pending.
- The payment trigger locks the invoice before checking available funds. Reviewing a payment is restricted to a workspace owner. Reviewed entries cannot be edited into different transactions.

## Plans and usage

| Initial plan | LKR per month | Staff seats | Requests per month | Storage |
| --- | ---: | ---: | ---: | ---: |
| Starter | 1,990 | 2 | 50 | 2 GiB |
| Professional | 4,990 | 10 | 300 | 20 GiB |
| Business | 9,990 | 25 | 1,000 | 50 GiB |

New workspaces start on Professional. Defaults provide a 14-day trial with automatic approval. Turning off automatic approval makes new workspaces pending. The platform administrator can edit each plan and manually change a business to pending, trial, active or suspended. A trial must also be unexpired to conduct active work.

Quotas lock the business row before checking inserts. Usage comes from actual memberships, requests created since the first day of the current month in Colombo, and all recorded file bytes. The owner occupies a seat. Pending invitations reserve seats in the invitation flow. Cancelling a request leaves its creation in this month's count. Quota reductions leave existing records intact and can block new entries. Review usage before lowering a limit.

## Local seed

The [development launcher](../scripts/dev.ts) starts the local cluster and applies migrations. On an empty profile table it loads [seed.ts](../scripts/seed.ts), which creates fictional studios, people, requests, versions and financial records inside a transaction. [fixtures](../fixtures) contains the source images. The seed copies each sample to a private object path and records its digest, so two businesses can use the same sample without linking to the same file record. The local directory `.data/` is ignored by Git. See the [README](../README.md) for demo access.
