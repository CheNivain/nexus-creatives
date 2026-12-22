# Nexus Creatives

**Create. Collaborate. Approve.** A print studio can collect a brief, share versioned proofs, record a customer decision and release only the approved file for production.

[Open the pilot](https://nexus-creatives-61to.netlify.app) · [Pilot setup and limits](docs/cloudflare.md) · [Product requirements](docs/product.md) · [Development checklist](PROGRESS.md)

## Try it with one studio

1. Choose **Continue with email** at [shop registration](https://nexus-creatives-61to.netlify.app/register). Verify your mailbox on the Cloudflare Access screen and finish your profile. Save the recovery code in a password manager before continuing. Enter the studio name, contact details, branding, services and URL.
2. Open **Settings** to preview or copy the studio's public portal and download its QR code. Share that link with customers. In **Team**, invite a designer and production operator. Privately share the single-use invitation. The recipient has three days to verify the invited email and accept.
3. As a guest on another device, open the shop portal and submit a brief. Choose **Track request** to use this browser or **Copy one-time link** to open it elsewhere. Once opened, bookmark the resulting page and use that browser for up to seven days. Anyone who claims the unused link can review and approve the job. Keep it private.
4. As owner, assign the request. The designer opens **My assignments** and uploads proof 1. The customer can request a revision, compare the next proof and select **Approve for production** followed by **Confirm approval**. There is no customer account or approval PIN.
5. Download the PDF approval. Production can now open the approved version and move through production, collection or delivery and completion. Use quotations, invoices and payments to track LKR balances.
6. Check **Subscription → Last 30 days** for new requests, file counts, average file size and bytes added. Track actual D1 reads and writes in Cloudflare and credit consumption in Netlify.

The hosted pilot uses **Netlify and Cloudflare only**. It has in-app updates and manual sharing. Cloudflare Access handles staff email codes. Send invitations, customer updates and documents directly. It uses a possession check for guest approvals, without independent verification of the customer’s mailbox or legal identity. Begin with fictional orders. Read the [privacy policy](https://nexus-creatives-61to.netlify.app/privacy) and [terms](https://nexus-creatives-61to.netlify.app/terms). See [pilot boundaries](docs/cloudflare.md) before using real customer data.

## Run the seeded local demo

Install Git and Node.js 24 with npm. Open a terminal in a folder where you can create projects, as a regular user. Run one line at a time.

```sh
git clone https://github.com/CheNivain/nexus-creatives.git
cd nexus-creatives
npm ci
npm run dev
```

Visit [localhost:3000](http://localhost:3000) when Next.js is ready. The first launch installs the schema in a private, embedded PostgreSQL cluster, creates fictional studios and writes sample files under the ignored `.data/` directory. No cloud account, Docker, or environment file is needed. Use **Explore demo** for the Colombo owner or the role buttons on **Sign in**. Stop with Ctrl+C. Data persists on restart. To start fresh, stop the server and rename `.data` to a backup name first.

If the database port is occupied, run `NEXUS_DB_PORT=54550 npm run dev` in a POSIX shell. If the PostgreSQL binary reports missing symlinks, reinstall with npm lifecycle scripts enabled. Windows users can use WSL. The frontend and backend use the same Next.js server.

### Demo accounts

The local-only password is `NexusDemo!26`. These are fictional identities. The hosted pilot never receives the seed or test inbox.

| Role | Email |
| --- | --- |
| Business owner | owner@colombo.test |
| Designer | designer@colombo.test |
| Production | production@colombo.test |
| Customer | customer@colombo.test |
| Platform administrator | admin@nexus.test |

Substitute `malabe.test` or `ceylon.test` for the other studios. The portals are `/p/colombo-print-studio`, `/p/malabe-digital-press` and `/p/ceylon-creative-prints`. Local mail is at `/dev/inbox`. Open review links in a different browser profile from the studio team. Never put the development server on a public network.

### Checks

```sh
npm run typecheck
npm run lint
npm test
npm run build
```

Tests use disposable database clusters. For browser tests, leave `npm run dev` running, open a second terminal in the project and run the following commands.

```sh
npx playwright install chromium
npm run test:e2e
```

Set `CHROMIUM_PATH` to an existing Chromium executable if needed. The local suite creates new fictional accounts and jobs. It depends on the local inbox. Never point it at a live studio.

## Architecture and operations

- [Cloudflare D1 and Netlify pilot](docs/cloudflare.md) describes the live runtime, release process, security model and storage ceilings.
- [Product requirements and roles](docs/product.md) and [technical reference](docs/architecture.md) cover the workflow and original PostgreSQL edition.
- [Schema](docs/database.md), [security](docs/security.md) and [capacity planning](docs/pilot.md) cover the relational edition and longer-term tradeoffs. The optional historical provider instructions do not apply to the live deployment.
- [Environment template](.env.example) contains placeholders. Private credentials belong only in the relevant runtime. Never add them to Git.
