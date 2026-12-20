# Netlify and Cloudflare pilot

The pilot uses Next.js on Netlify, a private HTTP Worker and D1. It does not connect to any other backend or email service. The default local launcher runs the separately tested PostgreSQL edition, which has an isolated development inbox and database triggers. The pilot uses the same interface and its own server-side policies in `src/pilot`.

## What the shop should know

- Start with small test orders. The pilot accepts JPEG, PNG, WebP and PDF files totalling up to **3 MiB per submission**. There is a shared safety ceiling of **300 MiB of raw files**. Commercial plan sizes on the subscription screen are provisional. The smaller pilot limits take precedence. There is no paid gateway or automatic billing.
- A customer who needs history should register and sign in before submitting. Guest access uses a private link issued on submission, valid for seven days, with a separate PIN for approval. Staff cannot approve client work from their studio accounts. Losing the link or PIN can require a fresh submission. A guest's typed name and email are self-reported. Confirm the customer independently before a costly job.
- An owner can add work for an existing customer with an account-linked order. New guests start through the public portal themselves. Share the public portal freely. Keep invitation links private. No automatic email delivery, scheduled mail, or mailbox verification operates in this edition. Save the single-use account recovery code offline.
- Development accounts, seeded files and the test inbox are absent from hosted mode. No platform admin is granted by public registration. Operator elevation requires an authorized offline change to the encrypted state after independent identity verification.
- Check the 30-day figures in **Subscription**, the Netlify team usage page, and the Cloudflare D1 Metrics tab weekly. A planning example of 50 jobs × three 1 MiB files consumes about 150 MiB per month before encoding. File count and tenant data determine the real rate. Set a review point at 150 MiB. Check actual provider allowances before expanding. The app does not authorize purchases.

## Infrastructure

The Worker binds a database as `DB`. Apply [the D1 schema](../cloudflare/pilot.sql) once to the dedicated empty database, upload [the module](../cloudflare/worker.mjs) and bind a random secret as `SERVICE_KEY`. The server checks this bearer secret on every call. It exposes only indexed data operations. No client receives the key. Opening the Worker URL directly returns 403.

On the personal Netlify site set the following values for the production build and functions. Keep the secret values private, back them up securely, and restrict access to site settings. The free plan uses ordinary production environment variables.

| Setting | Purpose |
| --- | --- |
| NEXT_PUBLIC_PILOT | Set to 1 at build time to select the Cloudflare mode. This flag is public. |
| APP_URL | Canonical HTTPS site origin, without a trailing slash. Other origins are denied. |
| PILOT_URL | HTTPS URL of the dedicated Worker. |
| PILOT_SERVICE_KEY | Same random value as the Worker secret. |
| APP_SECRET | Independent 32-byte random key, hex encoded. Retain securely. Losing it makes stored data unreadable. |

Generate each secret separately with a password manager or `openssl rand -hex 32`. Never commit the values. Do not rotate APP_SECRET without decrypting, re-encrypting and testing recovery of all existing records and files first.

The repository includes the Netlify build command, Node version and explicit Next.js adapter in `netlify.toml`. Deploy from a clean archive of the desired commit. The current deployment is an uploaded snapshot. Pushing a new commit alone does not update the site. Check the live homepage, a form POST, sign-in and the private file path on each release. Keep the previous deploy available for rollback.

## Data flow and risks

The public homepage uses a static starting price list and no D1 reads. For protected operations the Node server reads a compressed, authenticated encrypted snapshot from one indexed D1 row. It checks the session, tenant and role server-side. File bytes are encrypted per file and split into numbered chunks. Downloads require a 15-minute signed URL and the server verifies the SHA-256 digest. Files are never fetched merely to calculate usage. Account passwords and approval PINs use salted scrypt hashes. Throttling counters expire after ten minutes.

When a mutation changes data, the Worker batches file inserts and a conditional snapshot replacement against the last revision. Competing writers get a conflict and must refresh. This trades low row reads for transferring the whole compressed state and serializing writes across studios. The metadata ceiling is 1,750,000 encoded characters. Plan to move to partitioned or normalized records well before this boundary. Benchmark with synthetic files and representative order volume.

The Worker does not independently validate the business state machine or offer PostgreSQL RLS. Role checks, immutable evidence checks and approval gates are enforced by the application, while D1 protects the atomic revision. An independent database constraint on production is implemented in the local PostgreSQL edition only. This pilot needs a separate security review, verified customer identity, attachment scanning, backups with tested recovery, a retention agreement, independent database enforcement and more granular storage before commercial reliance. The shared snapshot and self-registration are appropriate only for a controlled low-volume test. Avoid sensitive or irreplaceable artwork.
