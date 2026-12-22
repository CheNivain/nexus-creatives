# Netlify and Cloudflare pilot

The pilot uses Next.js on Netlify, a private HTTP Worker and D1. Cloudflare Access handles staff email verification. Google and Apple are optional identity providers. The default local launcher runs the separately tested PostgreSQL edition, which has an isolated development inbox and database triggers. The pilot uses the same interface and its own server-side policies in `src/pilot`.

## What the shop should know

- Start with small test orders. The pilot accepts JPEG, PNG, WebP and PDF files totalling up to **3 MiB per submission**. There is a shared safety ceiling of **300 MiB of raw files**. Commercial plan sizes on the subscription screen are provisional. The smaller pilot limits take precedence. There is no paid gateway or automatic billing.
- Every order starts on the public portal. A single-use link grants access to only that job. Link previews do not consume it. The first explicit claim creates a secure, HTTP-only browser cookie until seven days from submission. Bookmark the resulting page in that browser. A new browser or cleared cookies cannot reopen it. Keep the unused link private. The owner can revoke access, which also invalidates the cookie.
- Approval requires **Approve for production** and **Confirm approval** on the current proof. Possession of the active session is sufficient, and the customer's legal identity is not verified. Independently confirm the buyer before costly work. The shop retains operational records. Customers have no sign-in, order history or access through an email match.
- Staff register after verification. For email accounts, copy the recovery code and keep it in a password manager. New staff use a privately shared invitation within three days. Match the verified address exactly. Invitations and order updates are shared manually. The owner can share a QR code or a portal URL. Guests on older unclaimed links can claim them once while they remain valid.
- Development accounts, seeded files and the test inbox are absent from hosted mode. No platform admin is granted by public registration. Operator elevation requires an authorized offline change to the encrypted state after independent identity verification.
- Check the 30-day figures in **Subscription**, the Netlify team usage page, and the Cloudflare D1 Metrics tab weekly. A planning example of 50 jobs × three 1 MiB files consumes about 150 MiB per month before encoding. File count and tenant data determine the real rate. Set a review point at 150 MiB. Check actual provider allowances before expanding. The app does not authorize purchases.

## Sign-in configuration

The hosted app checks the provider's signature, issuer, audience, expiry, redirect state and identity. A new shop or invitation requires a verified session. Existing password users verify their mailbox and confirm their original password once. The service does not merge accounts just because two providers return the same email. Password recovery cannot grant a fresh verification. Social sign-in accounts use the provider’s recovery process.

Set secrets in [the personal project’s environment settings](https://app.netlify.com/projects/nexus-creatives-61to/configuration/env). Only provide server-side production variables, including for functions. Never prefix provider credentials with NEXT_PUBLIC. Redeploy after changes. Enable only providers you have configured.

| Provider | Setup | Registered callback URL |
| --- | --- | --- |
| Cloudflare email PIN | Access SaaS OIDC, email OTP only, openid and email scopes and authorization code with PKCE. Set CLOUDFLARE_ACCESS_ISSUER, CLOUDFLARE_ACCESS_CLIENT_ID and CLOUDFLARE_ACCESS_CLIENT_SECRET. | https://nexus-creatives-61to.netlify.app/identity/email/callback |
| Google | Create a Google Auth Platform web client, configure the consent screen, production audience or test users, and set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. | https://nexus-creatives-61to.netlify.app/identity/google/callback |
| Apple | In Apple Developer, enable Sign in with Apple for a primary App ID, register the web domain and Services ID, and configure APPLE_CLIENT_ID (Services ID), APPLE_TEAM_ID, APPLE_KEY_ID and APPLE_PRIVATE_KEY (the .p8 PEM). | https://nexus-creatives-61to.netlify.app/identity/apple/callback |

When invited, choose Share My Email on Apple or use the exact relay address the owner invited. The Cloudflare application is scoped solely to sign-in. It must never be used as a direct authorization grant to a shop. Only a valid invitation or shop creation establishes membership. Review Access user counts during the pilot. The ordinary customer journey does not go through Access.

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

The public homepage uses a static starting price list and no D1 reads. For protected operations the Node server reads a compressed, authenticated encrypted snapshot from one indexed D1 row. It checks the session, tenant and role server-side. File bytes are encrypted per file and split into numbered chunks. Downloads require a 15-minute signed URL and the server verifies the SHA-256 digest. Files are never fetched merely to calculate usage. Account passwords use salted scrypt hashes. Recovery codes and order access secrets are stored as hashes. Throttling counters expire after ten minutes.

When a mutation changes data, the Worker batches file inserts and a conditional snapshot replacement against the last revision. Competing writers get a conflict and must refresh. This trades low row reads for transferring the whole compressed state and serializing writes across studios. The metadata ceiling is 1,750,000 encoded characters. Plan to move to partitioned or normalized records well before this boundary. Benchmark with synthetic files and representative order volume.

The Worker does not independently validate the business state machine or offer PostgreSQL RLS. Role checks, immutable evidence checks and approval gates are enforced by the application, while D1 protects the atomic revision. An independent database constraint on production is implemented in the local PostgreSQL edition only. This pilot needs a separate security review, verified customer identity, attachment scanning, backups with tested recovery, a retention agreement, independent database enforcement and more granular storage before commercial reliance. The shared snapshot and self-registration are appropriate only for a controlled low-volume test. Avoid sensitive or irreplaceable artwork.
