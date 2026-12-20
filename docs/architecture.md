# Technical architecture

> This is reference documentation for the PostgreSQL edition. The active hosted pilot uses [Cloudflare and Netlify](cloudflare.md).

Nexus Creatives uses one Next.js App Router application, one PostgreSQL database and a private file store. Business IDs partition operational rows. A tenant can change a portal name without moving historical data.

## Request path

```mermaid
flowchart LR
  U[Browser] -->|Forms and signed file requests| A[Next.js server]
  A -->|Identity checks| H[Supabase Auth]
  A -->|Role checks and transactions| P[(PostgreSQL)]
  A -->|Private file operations| S[Supabase Storage]
  P --> Q[Encrypted email outbox]
  Q --> M[Delivery worker]
  M -->|Resend API| E[Mailbox]
```

The local launcher replaces the three hosted services with a loopback PostgreSQL cluster, password hashes and a private directory. It keeps email messages in a test inbox. The local and hosted paths share the same workflow code, migrations and SQL triggers. See [Supabase setup](supabase.md) for the service configuration and [security boundaries](security.md) before connecting to live data.

| Location | Responsibility |
| --- | --- |
| `src/app` | Routes, page layout, loading and error states and the API dispatcher |
| `src/components` | Interactive screens, account forms, shared controls, management, proofing and finance |
| `src/lib` | TypeScript contracts, Zod schemas, status names, API client and pricing helpers |
| `src/server/auth.ts`, `core.ts` | Sessions, selected workspace, rate limits, authorization helpers, audit writes and encrypted mail payloads |
| `src/server/manage*.ts` | Branding, onboarding, invitations, team membership, customer records, plans and platform operations |
| `src/server/workflow*.ts` | Access to a request, validation and mutations, notifications, approval exports |
| `src/server/files.ts`, `supabase.ts`, `mail.ts`, `maintenance.ts` | Storage adapter, signed downloads, hosted clients, email delivery, cleanup and deadline reminders |
| `src/server/finance*.ts` | LKR document creation, payment review, PDF generation, filtering and aggregates |
| `supabase/migrations`, `scripts` | SQL schema, migration runner, development launcher and deterministic sample scenarios |
| `tests` | Unit, database, integration and browser scenarios |

The client sends form fields and files to `POST /api/{area}/{action}`. The server reconstructs the user and workspace from cookies, parses values, checks the action and returns JSON or a PDF. Dates for deadlines are calendar dates. Timestamps identify instants. Reporting uses `Asia/Colombo` for local calendar boundaries. Files are returned to the browser through signed `GET /api/file/{id}` URLs after the server loads and verifies the complete object.

## Request lifecycle

The table lists database state changes permitted by the application. A single action can perform multiple steps inside one transaction. For example, assigning a new request first moves it to review. The workflow service checks who may act. PostgreSQL independently enforces the graph, designer assignment and proof invariants.

| Current state | Next states | Conditions and actor |
| --- | --- | --- |
| `new` | `review`, `cancelled` | Owner starts review, assigns or quotes through review, or cancels. |
| `review` | `awaiting_info`, `quotation`, `assigned`, `cancelled` | Owner requests clarification with a message, sends quotation, assigns or cancels. |
| `awaiting_info` | `review`, `quotation`, `cancelled` | Owner resumes, quotes or cancels. A customer or owner reply resumes review. |
| `quotation` | `awaiting_info`, `assigned`, `cancelled` | Owner follows up, assigns or cancels. |
| `assigned` | `awaiting_info`, `designing`, `cancelled` | Owner requests information or cancels. Owner or designer starts design. Upload from assigned passes through designing. |
| `designing` | `assigned`, `pending`, `cancelled` | Owner reassigns or cancels. The assigned designer submits a new version. |
| `pending` | `changes`, `approved`, `cancelled` | Customer requests a revision or approves the latest version. Owner edits specifications or cancels. |
| `changes` | `assigned`, `designing`, `pending`, `cancelled` | Owner may reassign or cancel. Designer revises and submits a new proof. |
| `approved` | `production`, `changes`, `cancelled` | Owner or operator starts production. Owner may first change specifications, invalidating prior consent, or cancel. |
| `production` | `ready` or `delivery` | Owner or operator uses the fulfilment method stored with the approved specifications. |
| `ready`, `delivery` | `completed` | Owner or operator records completion. |
| `completed`, `cancelled` | None | Terminal request states. |

Job comments and pricing records have separate histories. Sending an invoice does not move a job into production. A comment does not replace a formal revision request.

### Concurrent actions and proof identity

1. The workflow handler resolves the request from the authenticated user or a hashed guest token. It locks the request row for mutation, then validates guest expiry and revocation again.
2. The handler compares the submitted `revision` with the request row. A stale edit returns HTTP 409. Reopen the current record and review it before retrying. This counter advances on request updates. It is independent of the artwork version number.
3. A designer submits an immutable file and a new `artwork_versions` row. The trigger requires the next number, the assigned designer, matching specifications and a design or changes state. Inserting the version advances the job to pending approval.
4. Customer approval requires the exact confirmation text, latest version, customer identity, current specification snapshot, file ID and checksum. Each version admits at most one approval. An approval trigger moves the request to approved.
5. Entering production creates one production record linked to the current approval. Further transitions verify that the latest version still matches. The operator receives only the current authorized proof.
6. Activity events, audit entries and queued notifications are written within the business transaction. A failed transaction cannot leave an approval with a partially updated request. Object storage has a separate lifecycle. See [file retention](security.md#retention-and-recovery).

## Reporting and finance

The ledger keeps quotes and invoices separate. Quotation conversion copies a document into the invoice workflow, with at most one conversion per quotation. Amounts use decimal SQL types. Receipts are private files. The balance logic lives in [the database](database.md#financial-calculations).

Business analytics use requests submitted within the selected Colombo date range. Customer, designer, status and service category filters narrow that set. The volume series counts requests by submission date and identifies how many of them are currently completed. Revenue for that selection is verified money on those requests. It can include payments made outside the selected submission dates. Average turnaround starts at submission of the approved version. Average revisions count revision events across requests with at least one proof, including zero-revision requests. The platform's plan revenue estimate is separate from the printer's customer ledger.
