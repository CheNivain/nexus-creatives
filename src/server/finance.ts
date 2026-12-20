import { randomBytes } from "node:crypto";
import { z } from "zod";
import {
  db,
  audit,
  fail,
  requireActive,
  requireRole,
  type Context,
} from "@/server/core";
import { saveFile, getFile } from "@/server/files";
import { issueQuote } from "@/server/workflow";
import {
  colomboDay,
  createDocument,
  recordPayment,
  currency,
  totals,
} from "@/lib/finance";
import {
  customerRecords,
  documentAddress,
  ledgerOptions,
  listLedger,
  readDocument,
} from "./finance-ledger";
import { analytics } from "./finance-analytics";

function payload(form: FormData) {
  const json = z.string().max(30000).parse(form.get("data"));
  try {
    return JSON.parse(json) as unknown;
  } catch {
    fail("Check the document details and try again.");
  }
}

async function issue(ctx: Context, businessId: string, form: FormData) {
  const doc = createDocument.parse(payload(form));
  const id = z.uuid().parse(form.get("operation"));
  const quotation = doc.ledger === "quotations";
  if (doc.due_date < colomboDay()) fail("Choose today or a later date.");
  const number = [
    quotation ? "QT" : "INV",
    colomboDay().slice(0, 4),
    randomBytes(5).toString("hex").toUpperCase(),
  ].join("-");
  return db.begin(async (sql) => {
    const [request] =
      await sql`select status from requests where business_id=${businessId} and id=${doc.request_id} for update`;
    if (!request) fail("Request not found", 404);
    if (request.status === "cancelled")
      fail("This request was cancelled.", 409);
    const [issued] =
      await sql`select number from ${sql(doc.ledger)} where id=${id}
      and request_id=${doc.request_id} and business_id=${businessId}`;
    if (issued) return { id, number: issued.number };
    if (doc.quotation_id) {
      const [source] =
        await sql`select converted_to from quotation_totals where id=${doc.quotation_id}
        and request_id=${doc.request_id} and business_id=${businessId}`;
      if (!source) fail("Quotation not found", 404);
      if (source.converted_to) fail("Already converted to an invoice.", 409);
    }
    const details = {
      id,
      business_id: businessId,
      request_id: doc.request_id,
      number,
      due_date: doc.due_date,
      discount: doc.discount,
      tax: doc.tax,
      notes: doc.notes,
      ...(!quotation && { quotation_id: doc.quotation_id || null }),
    };
    await sql`insert into ${sql(doc.ledger)} ${sql(details)}`;
    const itemTable = quotation ? "quotation_items" : "invoice_items";
    const itemRows = doc.items.map((item) => ({
      ...item,
      business_id: businessId,
      [quotation ? "quotation_id" : "invoice_id"]: id,
    }));
    await sql`insert into ${sql(itemTable)} ${sql(itemRows)}`;
    const { total } = totals(doc.items, doc.discount, doc.tax);
    const message = `${quotation ? "Quotation" : "Invoice"} ${number} · ${currency(total)} · ${quotation ? "Valid until" : "Due"} ${doc.due_date}`;
    await issueQuote(
      sql,
      ctx,
      doc.request_id,
      message,
      quotation ? undefined : "invoice",
    );
    await audit(sql, ctx, doc.ledger + ".issued", {
      id,
      number,
      request_id: doc.request_id,
      total,
    });
    return { id, number };
  });
}

async function payment(ctx: Context, businessId: string, form: FormData) {
  const data = recordPayment.parse(payload(form));
  const id = z.uuid().parse(form.get("operation"));
  if (data.paid_at > colomboDay())
    fail("Payment dates cannot be in the future.");
  const file = form.get("receipt");
  return db.begin(async (sql) => {
    const [invoice] =
      await sql`select id from invoices where business_id=${businessId} and id=${data.invoice_id} for update`;
    if (!invoice) fail("Invoice not found", 404);
    const [duplicate] =
      await sql`select id from payments where id=${id} and invoice_id=${invoice.id} and business_id=${businessId}`;
    if (duplicate) return { id };
    const [balance] =
      await sql`select outstanding-pending as available from invoice_totals
      where id=${data.invoice_id} and business_id=${businessId}`;
    if (Number(balance.available) < data.amount) {
      fail(
        "Payment exceeds the unallocated balance. Check pending payments.",
        409,
      );
    }
    const receipt =
      file instanceof File ? await saveFile(sql, businessId, file) : null;
    await sql`insert into payments ${sql({ ...data, id, receipt_id: receipt?.id || null, business_id: businessId })}`;
    await audit(sql, ctx, "payments.recorded", {
      id,
      invoice_id: data.invoice_id,
      amount: data.amount,
    });
    return { id };
  });
}

export async function finance(
  ctx: Context,
  action: string,
  form: FormData,
): Promise<unknown> {
  if (action === "pdf" || action === "documents")
    return customerRecords(ctx, action, form);
  const { user, businessId } = requireRole(ctx, "owner");
  await requireActive(businessId);
  switch (action) {
    case "list":
      return listLedger(businessId, form);
    case "options":
      return ledgerOptions(businessId, form);
    case "analytics":
      return analytics(businessId, form);
    case "source": {
      const {
        ledger,
        id,
        request_id: requestId,
      } = documentAddress.parse(Object.fromEntries(form));
      return readDocument(db, { ledger, id, businessId, requestId });
    }
    case "issue":
      return issue(ctx, businessId, form);
    case "record":
      return payment(ctx, businessId, form);
    case "receipt": {
      const id = z.uuid().parse(form.get("id"));
      const [row] =
        await db`select receipt_id from payments where business_id=${businessId} and id=${id}`;
      if (!row?.receipt_id) fail("No receipt on this payment", 404);
      return getFile(db, businessId, row.receipt_id);
    }
    case "review": {
      const id = z.uuid().parse(form.get("id"));
      const decision = z.enum(["verify", "reject"]).parse(form.get("decision"));
      return db.begin(async (sql) => {
        const update =
          decision === "verify"
            ? sql`verified_at=now(), verified_by=${user.id}`
            : sql`rejected_at=now(), rejected_by=${user.id}`;
        const [row] = await sql`update payments set ${update} where id=${id}
          and business_id=${businessId} and verified_at is null and rejected_at is null returning invoice_id`;
        if (!row) fail("Payment unavailable or already reviewed.", 409);
        await audit(sql, ctx, "payments." + decision, {
          id,
          invoice_id: row.invoice_id,
        });
        return { id };
      });
    }
    default:
      fail("Unknown finance action", 404);
  }
}
