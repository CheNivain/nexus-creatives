# Configuring Supabase for a staging environment

> This is reference documentation for the PostgreSQL edition. The active hosted pilot uses [Cloudflare and Netlify](cloudflare.md).

The local demo needs no Supabase account. The steps below are for a future hosted test with a separate Supabase project and a known HTTPS application address. They do not deploy the application. Use synthetic data until the [pilot checks](pilot.md) pass.

## 1. Prepare the project

1. Choose an isolated project and a region near the users and application runtime. Use PostgreSQL 15 or later for security-invoker views. Keep development, staging and production databases separate.
2. Save the database connection URI from **Connect**, the project URL and the appropriate server-side and publishable API keys. Treat the database password and privileged key as secrets. Use a direct or session-pool connection for schema migrations. A transaction-pool connection is suitable for short-lived application processes with prepared statements disabled.
3. Enable email and password authentication and **Confirm email**. Set the Site URL to the exact HTTPS origin, for example `https://staging.example.org`. Add that origin's `/login` and `/reset` paths to the allowed redirects. Keep the allowlist narrow.
4. Configure a sender for Supabase Auth email. For a real pilot, verify custom SMTP delivery to external addresses. The SMTP service for Auth is separate from the application's Resend API integration.

## 2. Provide server settings

Use private runtime settings or an ignored, access-restricted environment file. Refer to [the example](../.env.example) for variable names. Do not add a `NEXT_PUBLIC_` prefix. No client-side Supabase key is needed for these screens.

| Variable | Value and effect |
| --- | --- |
| `APP_URL` | Canonical HTTPS origin, with no application subpath. Used for origin checks and email links. |
| `APP_SECRET` | At least 32 random characters, unique to this environment. Signs downloads, derives the email encryption key and protects audit source identifiers. Keep stable across all instances. |
| `DATABASE_URL` | Secure PostgreSQL URI. Use the exact project host, port, database name and user. Percent-encode special characters in credentials. Verify the server certificate and hostname, for example with `sslmode=verify-full` and a trusted project CA where needed. |
| `SUPABASE_URL` | Project API origin from Supabase. |
| `SUPABASE_ANON_KEY` | Project's publishable or legacy anon key for the Auth client. |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only privileged key for private Storage operations. |
| `RESEND_API_KEY` | Resend API key scoped to the sender. Required for invitation, review and job emails outside the demo. |
| `MAIL_FROM` | Verified sender address, optionally with a display name. |
| `NEXUS_LOCAL` | Leave unset on hosted environments. The local launcher sets this itself. |
| `NEXUS_DB_PORT` | Optional local PostgreSQL override when port 54549 is occupied. |

Generate a random value locally with the command below and transfer the result directly to a secret manager. Keep it out of logs and commits.

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

## 3. Initialize the database once

Use a trusted workstation and a clean checkout. Install the dependencies, including the development tools needed to run the migration script.

```sh
npm ci
```

Check the destination project first. Applying migrations changes the selected database. The migration runner reads the shell environment directly. With a securely supplied `DATABASE_URL`, run the following from the repository root.

```sh
npm run db:migrate
```

Alternatively, if the staging connection is in a private `.env.local` file, explicitly load it for the runner.

```sh
node --env-file=.env.local --import tsx scripts/migrate.ts
```

Choose one migration path. The runner uses its own migration ledger. Avoid applying the same files again through another migration tool. Migration creates the plan catalogue and settings. It does not seed fictional people.

The migration identity needs permission to create application objects and to provision the private bucket. The runtime connects directly over SQL and needs access to application tables despite default-deny RLS. The schema assumes a trusted owner-equivalent server connection. Before granting live access, review how to restrict this principal to application objects, separate it from the migration identity and test with the exact grants selected. Never hand a privileged connection to a browser.

Run these read-only checks in the Supabase SQL Editor.

```sql
select name, applied_at from public.nexus_migrations order by name;
select id, name, price, staff_limit, request_limit, storage_limit
from public.plans order by price;
select id, public from storage.buckets where id = 'artwork';
select tablename, rowsecurity from pg_tables
where schemaname = 'public' and not rowsecurity;
```

Check for every migration filename, three initial plans, a private bucket and no unprotected application tables. If Storage was unavailable during migration, create a **private** bucket named `artwork` in the Storage dashboard. Keep anonymous and authenticated object policies closed. Restrict permitted types to JPEG, PNG, WebP and PDF. Set a bucket limit compatible with the smallest upload limit in the delivery path. An existing project may have permissive policies for other applications. Review them explicitly.

## 4. Configure authentication templates

Use the normal confirmation template that links to the Supabase confirmation URL. The SDK provides the login redirect. A minimal **Confirm signup** email body is shown below.

```html
<p>Confirm your Nexus Creatives account.</p>
<p><a href="{{ .ConfirmationURL }}">Confirm email address</a></p>
<p>After confirmation, sign in with the same email address.</p>
```

The **Reset password** template must send the recovery token hash to the app's reset page. Set Site URL without a trailing slash.

```html
<p>Use this one-time link to choose a new password.</p>
<p><a href="{{ .SiteURL }}/reset?token={{ .TokenHash }}">Reset password</a></p>
<p>If you did not request this email, you can ignore it.</p>
```

The server verifies the hash using the recovery OTP type when the form is submitted, updates the password and removes prior application sessions. Disable email tracking that rewrites sensitive links. Confirm both flows in a fresh browser. For an invitation, sign in with the invited email and reopen the original invitation if confirmation took you to the login page.

## 5. Set up the first administrator

Register a dedicated administrator account, verify its email and sign in once so the application creates the profile. Leave that account out of all studios. An authorized database operator can promote the verified identity through the SQL Editor. Substitute the exact Auth user UUID and lowercase email for the two example values. The two values must match the same confirmed account.

```sql
update public.profiles p
set platform_admin = true
from auth.users a
where p.id = a.id
  and a.email_confirmed_at is not null
  and p.id = '00000000-0000-0000-0000-000000000000'::uuid
  and p.email = 'admin@example.invalid'
  and p.email = lower(a.email)
  and not p.disabled
  and not exists (select 1 from public.members m where m.user_id = p.id)
returning p.id, p.email, p.platform_admin;
```

Expect exactly one row. Record the operator, approver and time of this manual bootstrap separately. Sign out and sign back in. Verify access to platform usage and settings, then verify denial of an unrelated studio's private request. Create a separate business owner through regular registration and open `/onboarding` after confirmation.

## 6. Verify business email and isolated access

- Verify the sender domain in Resend. Confirm invitations, private review links and completion messages reach test mailboxes. Customer review depends on email delivery. Auth emails use the separate setup above.
- The application queues encrypted payloads, performs background delivery attempts and removes successes. Delivery reserves up to ten messages at a time, with a ten-minute retry interval and a maximum of eight attempts. Configure scheduled retries for quiet periods, monitor undelivered rows and alert on exhausted retries. Never expose the outbox in a production UI.
- Verify the private bucket rejects direct anonymous reads. Open a valid signed file, change the signature and verify denial. Confirm the same URL fails after expiry.
- Check the Supabase Data API with both anonymous and regular authenticated roles against application tables. Expect access denied or zero rows. Test SQL cross-tenant relationships independently.
- Confirm `/dev/inbox` is unavailable and the login page has no demo shortcuts. Check that neither role selection nor a workspace cookie permits another tenant's records.

## 7. Schedule maintenance

Run the worker every five minutes from a trusted scheduler with the project dependencies installed. It needs `DATABASE_URL`, the HTTPS `APP_URL`, the same `APP_SECRET` used by the web server, and the two mail variables for delivery.

```sh
npm run mail:deliver
```

If loading private staging settings from a file, use the following command instead.

```sh
node --env-file=.env.local --import tsx scripts/mail.ts
```

The worker prunes expired records, queues deadline reminders and attempts one delivery batch. It still performs maintenance when email settings are missing. Monitor the number of waiting messages in addition to the exit code. A nonzero exit can indicate an exhausted retry limit or a worker failure. The local demo runs maintenance at startup and keeps messages in its test inbox.

Each request due today or tomorrow in Colombo receives at most one reminder per eligible staff member per due date. Owners and assigned designers receive reminders for unfinished work. Production staff are included for approved jobs and jobs in production. The worker skips inactive businesses, disabled staff and jobs that are ready, out for delivery, completed or cancelled.

For build and host considerations, continue to [the pilot guide](pilot.md).
