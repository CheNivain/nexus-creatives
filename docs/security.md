# Security and access control

> This is reference documentation for the PostgreSQL edition. The active hosted pilot uses [Cloudflare and Netlify](cloudflare.md).

The public portal is an intake page. Treat every review URL, signed download URL, invitation and password reset link as confidential. Use separate customer and staff email addresses when demonstrating consent.

## Role and permission matrix

The table describes application privileges. Server-side authorization applies even when someone knows a private URL or record ID.

| Principal | Scope | Permitted actions | Important exclusions |
| --- | --- | --- | --- |
| Platform administrator | Platform settings, workspaces, subscriptions, aggregate usage, profiles and selected administrative audit records | Edit plans, configure onboarding and limits, activate or suspend businesses, disable eligible users | No general artwork or request access, no approval rights, no silent support impersonation |
| Owner | Selected workspace | Manage brand, services, customers, employees and invitations. Assign, quote, invoice, verify payments, review, comment, update specifications, revoke links and run production. | Cannot approve for a customer or submit a proof as a designer. Cannot change their own team access. |
| Designer | Assigned requests in the selected workspace | Read requirements and references, start work, submit new proofs, read feedback, comment and inspect approval history | Cannot assign jobs, edit prices, view quote events, approve or start production. |
| Production operator | Approved and downstream jobs in the selected workspace | Read current approved proof, specifications, relevant customer details and production status. Advance fulfilment and completion. | No unapproved jobs, original attachments, superseded proof downloads, finance records or customer approval action. |
| Customer account | Orders tied to the signed-in customer's verified email | Read personal history, see proofs and pricing documents, comment, request revisions, approve the current version and export records | Cannot manage other customers or approve orders for a studio where that identity is staff. |
| Guest with emailed review link | One request | Read its proof history and documents, comment, submit feedback, approve the latest proof and download authorized records | No directory, team or account-wide history. Access expires or can be revoked. |
| Guest with tracking link | One request | Read basic progress and request a fresh email to the existing address | No attachments, private contact details, comments, prices or approval rights. |
| Public visitor | Active portal | Read business branding and services, submit a request | No request lookup by name, phone, email, reference or slug. |

The application has no exceptional support session. A service operator with database or storage credentials has infrastructure privileges beyond these roles. Give those credentials only to trusted server processes. Any future support access should require customer authorization, scope, expiry and a separate audit trail.

## Identity and tenant boundaries

- Hosted authentication checks Supabase credentials and confirmed email. The server creates an independent 12-hour session. An HTTP-only, SameSite=Lax cookie carries an opaque token. Only its SHA-256 digest lives in the database. Hosted cookies require HTTPS.
- A workspace cookie selects a context. The server reloads active membership and the user's disabled state. A supplied tenant ID by itself is insufficient. Email matching happens on the server. Public intake cannot overwrite an existing customer or retrieve their prior work.
- The studio invites an employee by address and role. The recipient must sign in with the same email. Invitations last three days and are consumed once. Owners can revoke outstanding invitations. Designers with unfinished assignments must be reassigned before losing design access.
- Supabase RLS is enabled without permissive browser policies for application tables. Browser roles have no direct row access. Server SQL runs with trusted database privileges and performs explicit tenant and role checks. RLS alone cannot protect against a bug in a privileged server query. Keep tenant keys in joins, ensure every new handler checks its role and test denial from an unrelated business.
- Account disablement clears application sessions. Use the application to revoke access and independently review Supabase sessions, active invitations, guest links and previously signed URLs during an incident. Avoid changing Auth email addresses outside a reviewed migration that reconciles profile and customer ownership.

## Proof links and downloads

The immediate confirmation token permits tracking. The server sends a separately generated review token to the customer's email. Both are random 32-byte values with a seven-day expiry. Authorization stores digests. The mail queue necessarily carries the deliverable link inside an encrypted payload.

Review links authorize a request, so an unexpired link can reveal newer versions on the same job. Approval always validates the latest version and current specifications. A forwarded link conveys bearer access, including the ability to approve from a signed-out browser. The studio should share the public portal freely and tell customers to keep review links private. A mailbox link establishes possession of the link. It cannot prove who physically clicked it. For high-value work, evaluate fresh identity verification at the moment of consent.

A signed download may be used by anyone holding it for up to 15 minutes, even after logout or guest-link revocation. The app signs the exact file ID and expiry with HMAC. It compares retrieved bytes with the stored SHA-256 before serving them with private, no-store headers. Reload a permitted job to refresh an expired URL. Never paste signed URLs or secrets into issue trackers, screenshots, analytics or logs.

## Operational controls

- Keep the development inbox, role shortcuts and local credential store on a private development machine with fictional data. The development inbox intentionally exposes all queued test mail to its visitors.
- Configure the exact HTTPS origin. Keep routes same-origin. The dispatcher checks browser origin and fetch metadata. Configure the reverse proxy to replace untrusted client-IP headers. Rate-limited actions use a ten-minute window. Verify shared-office and mobile-network behaviour before tuning.
- Accepted uploads are PDF, JPEG, PNG and WebP. The server checks size, image metadata and PDF boundary markers. This is basic type validation. Add malware scanning, quarantine, safe PDF processing and abuse controls before accepting untrusted commercial artwork. Set a hard body-size limit at ingress, including for requests without a content length.
- Use an independent secret per environment. Protect the application key, SQL credentials, service-role key and mail credentials in a secret manager. Rotating the application key invalidates signed URLs and prevents outstanding mail payloads from being decrypted. Drain or safely re-encrypt the queue first.
- Audit logs are operational evidence. Ordinary application updates and deletes are blocked. A database administrator can still alter the system. Consider independent append-only exports and formal signing if contractual needs require them.

## Retention and recovery

Agree on retention periods for drafts, approved files, financial records, customer identities, email failures and backups before a pilot. Document customer deletion requests and legal holds with qualified local advice. The code preserves historical approvals and versions. It does not implement a complete automatic retention or erasure workflow.

1. Revoke compromised links, invalidate sessions, suspend affected access and preserve timestamps and relevant audit IDs. Reissue private links only after confirming the destination.
2. Back up PostgreSQL and private object bytes separately. Store secrets needed for recovery in a separate protected location. A database backup alone cannot restore file contents.
3. Reconcile object keys with `files` regularly. A storage upload can succeed before its SQL transaction rolls back. Quarantine apparent orphans for review after a grace period. Retain any object tied to an order or approval under a hold.
4. Restore both stores into isolation and verify checksums, latest approval associations and the production queue. Disable outgoing mail during recovery. Revoke stale sessions and links before reopening.
5. Monitor [scheduled cleanup](supabase.md#7-schedule-maintenance). The worker removes expired sessions, public rate-limit windows, invitations and local reset rows. It removes guest tokens 30 days after expiry or revocation only if no approval references them. It also purges mail payloads older than seven days, including failed deliveries. Alert on failures well before that deadline.
