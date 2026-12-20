# Pilot planning and future Netlify deployment

> This is reference documentation for the PostgreSQL edition. The active hosted pilot uses [Cloudflare and Netlify](cloudflare.md).

This is an operational plan. No hosting purchase, application deployment or domain change is required for the [local demo](../README.md).

## Starting capacity

Plan for three to five studios, 50 requests per studio per month, three stored files per request and an average file size of 4 MiB. These are planning assumptions. Large-format and multi-page artwork can exceed them quickly.

| Resource | Estimate for this scenario | What to measure |
| --- | --- | --- |
| Workload | 150–250 new requests per month, up to 15–25 staff at five seats per studio | Concurrent uploads, PDF generation time, peak query latency |
| Private artwork | About 1.8–2.9 GiB added each month, 10.5–17.6 GiB over six months | Original references, every proof, receipts, logos and orphan objects |
| Download traffic | Roughly 7–12 GiB per month at four complete downloads per file | Additional previews and retransmissions, plus traffic from storage to the application and from the app to the browser |
| PostgreSQL | Start with 0.5–1 GiB for operational rows and indexes, allowing room to grow | Connection count, query latency, index sizes, table growth and backup size |
| Application | One managed Next.js runtime with Node.js 22.20+ or 24, near the database. Start load tests around 1 GiB memory per active instance. | Maximum request size, function duration, simultaneous buffers, image parsing and PDF workloads |
| Transactional email | About 1,500–3,750 messages per month at 10–15 deliveries per job, plus authentication emails | Peak hourly rate, bounces, delivery lag, vendor limits and retries |
| Recovery | Separate database and object backups. Start with a nightly copy and test restoration before onboarding. | Whether owners can tolerate losing up to one day. Choose more frequent backups where necessary. |

A 2 GiB subscription could hold about 170 average jobs at 12 MiB each before logos and receipts. Storage is cumulative. Fifty requests per month can exhaust this allowance during month four. A larger plan, shorter agreed retention or smaller source files may be necessary.

**Budget assumption** — Local development uses no paid infrastructure. A synthetic staging test may fit free allowances. For a live pilot, set a provisional budget of **USD 30–100 per month** across hosting, managed database, storage, backups and email, then obtain current provider quotes before committing. Treat this range as a planning allowance. It excludes staff, tax, domain registration and exceptional transfer volume. Set billing alerts and stop onboarding if measured usage exceeds the agreed budget.

## Future rollout sequence

1. **Prepare a clean release.** Lock the Node version, run `npm ci`, `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`. Run the Playwright suite against a separate seeded local development instance as described in the README. It creates records and uses the test inbox. Keep it away from real customers.
2. **Configure staging.** Use a separate [Supabase project](supabase.md), private bucket and test mailboxes. Apply migrations once from a trusted environment. Keep migration credentials out of automatic PR builds.
3. **Check hosting fit.** Use Netlify's Next.js integration with the application at the repository root and `npm run build`. The result requires dynamic App Router pages, Node route handlers, HTTP-only cookies, PostgreSQL, Sharp and private file responses. A static export cannot serve these functions. Verify current framework support, native package handling and region availability before enabling a build.
4. **Set server variables.** Follow the [environment table](supabase.md#2-provide-server-settings). Supply secrets to trusted runtime contexts only. Keep production secrets unavailable to untrusted previews and forks. Set a stable HTTPS `APP_URL`, configure Supabase allowed redirects accordingly, and keep `NEXUS_LOCAL` unset.
5. **Check transport limits before pilot traffic.** Try representative PDF and image bodies, including multiple files, plus a valid file just below the planned maximum. Check both uploads and downloads. Serverless request and response limits can be lower than the application's 20 MiB default per file. Multipart encoding adds overhead. Reduce the configured limit to a tested size or implement direct authenticated transfers before accepting larger jobs.
6. **Make delivery observable.** Verify background tasks run after responses on the chosen adapter. Schedule [the maintenance worker](supabase.md#7-schedule-maintenance) for reminders and retries independent of user visits. Test an outage, retry, deduplication and alerting. Confirm that no raw bearer links, email bodies or SQL secrets appear in hosting or analytics logs.
7. **Rehearse recovery and rollback.** Snapshot both stores. Verify a restore to isolation, recalculate checksums and test production authorization. Retain the previous compatible application release. For an incident, pause intake, preserve evidence and roll back only to code compatible with the current schema. Recover altered data through a reviewed migration or a rehearsed restore.
8. **Approve a limited rollout.** Review [access controls](security.md) and the [acceptance sequence](product.md#acceptance-review). Have each participating owner sign off on retention, customer communications, fulfilment and the meaning of approval. Start with one studio, then expand after reviewing evidence.

### Release checks

- Two distinct tenants cannot read one another's jobs, finance documents or private file metadata. A platform administrator cannot open proofs.
- The sole approval of a raced request targets the latest proof. A changed quantity invalidates it and forces fresh approval.
- A rejected payment releases reserved balance. A verified payment reduces outstanding balance. Partial payments reconcile correctly.
- Customer email, invitation acceptance and password recovery work with real test mailboxes. The development inbox and demo access are absent.
- Production download bytes match the authorized checksum. Corrupt or missing objects fail closed. Test the mobile PDF viewer on representative devices.
- The database pool remains within the project limit as functions scale. The current client can open up to ten connections per server process. Monitor total connection pressure across instances.

## Known limitations and work before commercial use

- **Hosted dependencies.** The local demo exercises PostgreSQL and private files without testing Supabase Auth, Supabase Storage, Resend, Netlify or a public TLS configuration. Staging verification is required.
- **Trust model.** The Next.js server uses privileged database access. Default-deny RLS blocks direct browser reads. Server-side authorization and scoped queries remain essential. Commission an independent security review before accepting sensitive files.
- **Guest identity.** Anyone holding a private emailed review URL may use it while valid, subject to the role checks. Revoking guest access does not invalidate an already issued short-lived file URL. The approval PDF is an evidence record, with no independent digital certificate or legal identity verification.
- **File handling.** Uploads and downloads pass through application memory. There is no antivirus service, print preflight, resumable transfer or automatic orphan reconciliation. The request list can load a full authorized set into the browser. Move filtering and pagination to the server and add size-appropriate previews as the archive grows.
- **Language and colour.** The built-in PDF fonts replace unsupported glyphs with question marks. Approval PDFs also attach a UTF-8 JSON record. Check Sinhala and Tamil content in the application and add embedded fonts with text shaping before using multilingual printed records. Browser colour appearance depends on device and display settings.
- **Operations.** File and order retention, archival, backup scheduling, centralized monitoring and formal support access require explicit operational work. No automatic subscription collection or recurring charge exists. The commercial model uses manual activation and estimated monthly plan value.
- **Financial scope.** This is a lightweight job ledger. It does not process cards, synchronize with a bank, file tax returns or provide full general-ledger accounting. Confirm required invoice fields and record retention with a local accountant.
