import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  createDocument,
  recordPayment,
  sections,
  colomboDay,
  currency,
  type FinancialDocument,
} from "@/lib/finance";
import { renderStatement } from "@/server/finance-pdf";
import { fail } from "@/server/core";
import {
  ledger,
  list,
  financialSummary as monthly,
  type Books,
  type Ledger,
  type JobLabel,
} from "./finance-ledger";
import { analytics } from "./finance-analytics";
import type { Context, State } from "./types";
import {
  requireRole,
  requireActive,
  saveFile,
  fileInfo,
  audit,
  now,
} from "./helpers";
import { access, issueQuote } from "./workflow";

export type FinanceState = Books;
export const emptyFinance = (): FinanceState => ({
  documents: [],
  payments: [],
});
export function financialSummary(s: State, businessId: string) {
  return monthly(s.finance, businessId);
}

function data(form: FormData) {
  const payload = z.string().max(30000).parse(form.get("data"));
  try {
    return JSON.parse(payload) as unknown;
  } catch {
    fail("Check the document details.");
  }
}

function document(
  s: State,
  book: Ledger,
  businessId: string,
  form: FormData,
): FinancialDocument {
  const id = z.uuid().parse(form.get("id"));
  const doc = book.entries.get(id);
  if (
    !doc ||
    doc.request_id !== form.get("request_id") ||
    doc.ledger !== form.get("ledger")
  )
    fail("Document not found", 404);
  const req = s.jobs.find(
    (j) =>
      j.request.business_id === businessId && j.request.id === doc.request_id,
  )?.request;
  const client = s.customers.find(
    (c) => c.business_id === businessId && c.id === req?.customer_id,
  );
  const studio = s.businesses.find((b) => b.id === businessId);
  if (!req || !client || !studio) fail("Document unavailable", 404);
  return {
    ...doc,
    paid: book.balance(doc).paid,
    request_title: req.title,
    request_reference: req.reference,
    name: client.name,
    company: client.company,
    email: client.email,
    business: studio.name,
    business_email: studio.email,
    address: studio.address,
    phone: studio.phone,
  };
}

function addresses(s: State, businessId: string) {
  const customers = new Map(
    s.customers
      .filter((c) => c.business_id === businessId)
      .map((c) => [c.id, c]),
  );
  const labels = new Map<string, JobLabel>();
  for (const { request: r } of s.jobs) {
    const customer = customers.get(r.customer_id);
    if (!customer || r.business_id !== businessId) continue;
    labels.set(r.id, {
      request_title: r.title,
      request_reference: r.reference,
      name: customer.name,
      company: customer.company,
    });
  }
  return labels;
}
function options(s: State, businessId: string, book: Ledger, form: FormData) {
  const labels = addresses(s, businessId);
  const section = z.enum(sections).parse(form.get("section"));
  if (section === "payments") {
    return book.documents
      .flatMap((d) => {
        if (d.ledger !== "invoices") return [];
        const { available } = book.balance(d);
        const label = labels.get(d.request_id);
        return available > 0 && label
          ? [
              {
                id: d.id,
                label: [d.number, label.name, label.request_title].join(" · "),
                available,
              },
            ]
          : [];
      })
      .reverse();
  }
  return s.jobs
    .flatMap(({ request: r }) => {
      const label = labels.get(r.id);
      return label && r.business_id === businessId && r.status !== "cancelled"
        ? [{ id: r.id, label: [r.reference, label.name, r.title].join(" · ") }]
        : [];
    })
    .reverse();
}
function issue(
  s: State,
  ctx: Context,
  businessId: string,
  book: Ledger,
  form: FormData,
) {
  const doc = createDocument.parse(data(form)),
    id = z.uuid().parse(form.get("operation"));
  const job = s.jobs.find(
    (j) =>
      j.request.business_id === businessId && j.request.id === doc.request_id,
  );
  if (!job) fail("Request not found", 404);
  if (job.request.status === "cancelled") fail("Request cancelled.", 409);
  const existing = book.entries.get(id);
  if (existing) {
    if (
      existing.request_id !== doc.request_id ||
      existing.ledger !== doc.ledger
    )
      fail("Document already issued", 409);
    return { id, number: existing.number };
  }
  if (doc.due_date < colomboDay()) fail("Choose today or a later date.");
  if (doc.quotation_id) {
    const source = book.entries.get(doc.quotation_id);
    if (
      !source ||
      source.ledger !== "quotations" ||
      source.request_id !== doc.request_id
    )
      fail("Quotation unavailable", 404);
    if (book.converted.has(source.id)) fail("Quotation already converted", 409);
  }
  const quote = doc.ledger === "quotations";
  const number = [
    quote ? "QT" : "INV",
    colomboDay().slice(0, 4),
    randomBytes(5).toString("hex").toUpperCase(),
  ].join("-");
  const record = {
    ...doc,
    id,
    number,
    business_id: businessId,
    created_at: now(),
  };
  const { total } = book.balance(record);
  const message = [
    quote ? "Quotation" : "Invoice",
    number,
    currency(total),
    (quote ? "Valid until " : "Due ") + doc.due_date,
  ].join(" · ");
  issueQuote(s, ctx, job, message, quote ? undefined : "invoice");
  s.finance.documents.push(record);
  audit(s, ctx, doc.ledger + ".issued", {
    id,
    number,
    request_id: doc.request_id,
    total,
  });
  return { id, number };
}

export async function finance(
  s: State,
  ctx: Context,
  action: string,
  form: FormData,
): Promise<unknown> {
  if (action === "pdf" || action === "documents") {
    const requestId = z.uuid().parse(form.get("request_id"));
    const token = z.string().max(512).nullable().parse(form.get("token"));
    const { role, job } = access(s, ctx, requestId, token);
    if (
      !["owner", "customer", "guest"].includes(role) ||
      job.request.id !== requestId
    )
      fail("Access denied.", 403);
    const businessId = job.request.business_id;
    requireActive(s, businessId);
    const book = ledger(s.finance, businessId);
    if (action === "pdf")
      return renderStatement(document(s, book, businessId, form));
    return book.documents
      .filter((d) => d.request_id === requestId)
      .reverse()
      .map(({ id, number, request_id, created_at, ledger }) => ({
        id,
        number,
        request_id,
        created_at,
        ledger,
      }));
  }
  const { user, businessId } = requireRole(s, ctx, "owner");
  requireActive(s, businessId);
  const book = ledger(s.finance, businessId);
  switch (action) {
    case "list":
      return list(book, form, addresses(s, businessId));
    case "options":
      return options(s, businessId, book, form);
    case "analytics":
      return analytics(s, businessId, book, form);
    case "source":
      return document(s, book, businessId, form);
    case "issue":
      return issue(s, ctx, businessId, book, form);
    case "record": {
      const payment = recordPayment.parse(data(form));
      const id = z.uuid().parse(form.get("operation"));
      const existing = book.payments.find((p) => p.id === id);
      if (existing) {
        if (existing.invoice_id !== payment.invoice_id)
          fail("Payment already exists", 409);
        return { id };
      }
      const invoice = book.entries.get(payment.invoice_id);
      if (!invoice || invoice.ledger !== "invoices")
        fail("Invoice not found", 404);
      if (payment.paid_at > colomboDay())
        fail("Payment dates cannot be in the future.");
      if (book.balance(invoice).available < payment.amount)
        fail(
          "Payment exceeds the unallocated balance. Check pending payments.",
          409,
        );
      const file = form.get("receipt");
      const receipt_id =
        file instanceof File
          ? (await saveFile(s, businessId, file)).id
          : undefined;
      s.finance.payments.push({
        ...payment,
        id,
        business_id: businessId,
        created_at: now(),
        receipt_id,
      });
      audit(s, ctx, "payments.recorded", {
        id,
        invoice_id: invoice.id,
        amount: payment.amount,
      });
      return { id };
    }
    case "receipt": {
      const id = z.uuid().parse(form.get("id"));
      const receipt = book.payments.find((p) => p.id === id)?.receipt_id;
      const file = s.files.find(
        (f) => f.id === receipt && f.business_id === businessId,
      );
      if (!file) fail("No receipt on this payment", 404);
      return fileInfo(file);
    }
    case "review": {
      const id = z.uuid().parse(form.get("id"));
      const decision = z.enum(["verify", "reject"]).parse(form.get("decision"));
      const p = book.payments.find((row) => row.id === id);
      if (!p || p.verified_at || p.rejected_at)
        fail("Payment unavailable or already reviewed.", 409);
      if (decision === "verify") {
        p.verified_at = now();
        p.verified_by = user.id;
      } else {
        p.rejected_at = now();
        p.rejected_by = user.id;
      }
      audit(s, ctx, "payments." + decision, { id, invoice_id: p.invoice_id });
      return { id };
    }
    default:
      fail("Unknown finance action", 404);
  }
}
