# Nexus Creatives product requirements

**Create. Collaborate. Approve.**

A printer needs to answer three questions before starting a job. Which file did the customer approve? What dimensions, materials and quantity did they authorize? Can the person operating the press retrieve that exact file? The product should preserve the answers even when the job spans several conversations, designers and versions.

Initial users are small and medium-sized print businesses in Sri Lanka. Studio owners can continue sharing their portals through WhatsApp. A customer can submit, review and approve in a mobile browser without installing software or creating an account.

## What a successful job looks like

| Stage | Requirement | Evidence to check |
| --- | --- | --- |
| Setup | Register the company, choose a unique portal address, logo, colour, services, contact details and hours. Invite staff. | The portal shows only the intended brand. A QR code and shared URL open the same page. |
| Intake | Distinguish existing artwork from a new design. Collect customer details, brief, quantity, measurements, materials, print instructions, deadline and fulfilment. | The studio receives a new request with the supplied attachments. The browser receives a reference and limited tracking link. A private link goes to the supplied mailbox. |
| Review | A studio owner can clarify requirements, quote, set a due date and priority, and assign a designer. | The designer can see the assigned brief and references. Another studio cannot see the job. |
| Proofing | A designer uploads numbered proofs. Customers can navigate PDFs, zoom, compare versions, comment and request changes. | Changing a proof preserves prior files and dated feedback. A revision requires a message. |
| Approval | The customer explicitly confirms spelling, artwork, design, dimensions and production specifications. | The current version alone can be approved. The downloadable approval record identifies the customer, timestamp, file ID, checksum, specifications and statement. |
| Production | Start work only from the current approval. Use the selected collection or delivery path. | The operator receives the approved version. Completion updates the order and sends a customer notification. |
| Commercial records | Quote in LKR, itemize invoices, apply a discount and tax, record partial payments and inspect receipts. | Verified payments reduce the balance. Pending payments reserve funds and rejected entries release them. |
| Management | Monitor queues, deadlines, workload, approvals, outstanding amounts, usage and subscription state. | Counts reflect permitted records. Platform administration exposes usage and administrative actions without a proof browser. |

The product distinguishes **request tracking**, **customer approval** and **payment verification**. Sharing a public URL grants no approval rights. Issuing an invoice or marking a payment as received cannot authorize production.

## Decision rules

- Each workspace has a stable internal ID. Its public slug is an address. Renaming the slug requires updating printed QR codes and links.
- Service names are per studio. Submission validates the chosen service and stores its name on the request to preserve history.
- Email identifies the customer within a studio. If the same person orders from multiple studios, the studios retain independent contact records. A signed-in customer may see their own orders across them.
- An owner can submit on behalf of a customer, then assign the job. A designer account submits the proof. A separate customer identity approves it. A studio with two seats can use its owner as the production operator.
- An old approval remains part of the record. Following a change to approved specifications, the new version must receive fresh consent, even if the bytes happen to be identical.
- An urgent order must still satisfy every approval check. After production starts, open a replacement job for a changed order.

See [the transition table](architecture.md#request-lifecycle), [access matrix](security.md#role-and-permission-matrix) and [commercial limits](database.md#plans-and-usage).

## Acceptance review

For release testing, use a new business and a customer email unrelated to staff. Use separate browser contexts for each role. Follow one attached request through assignment, proof one, mandatory revision feedback, proof two and final consent. Attempt to approve proof one. Race two approvals of proof two. Expect only one recorded approval. Compare the production download's SHA-256 to the original upload and the exported record. Exercise ready-for-collection and delivery on different orders. Confirm the recipient receives updates. Repeat with another company's account using the first request's ID and an unsigned file path. Both must fail.

Also test an approved specification change, a suspended trial, an expired invitation, anonymous access to private rows, a file over the configured limit and a pending payment above the available balance. Treat these as acceptance criteria. Consult the test results in the project handoff for what has actually run.

## Roadmap

1. **Before a pilot** — Validate Supabase Auth, Storage, email delivery and backups in an isolated staging project. Confirm host upload limits, add scanning and storage cleanup, test recovery and agree on retention and access policies. Review Sinhala and Tamil proof records with native speakers.
2. **Small pilot** — Have three to five businesses process real jobs only after consent and security review. Track approval turnaround, revisions per proofed request, overdue jobs, reprints caused by the wrong file, failed email delivery and bytes stored per request. Review support cases weekly.
3. **After usage data** — Evaluate direct resumable uploads, proof annotations, colour profiles, bleed and resolution checks, richer production handoffs, multilingual PDFs, quotation acceptance and billing automation. Price storage using observed file sizes and retention.
4. **Expansion** — Add industry-specific specifications for packaging, apparel and merchandise while preserving the approval and tenant boundaries.

The initial scope excludes print hardware control, inventory, automatic subscription collection, a payment gateway and paid WhatsApp messaging. See [pilot readiness and known limitations](pilot.md).
