import type { ISql } from "postgres";
import { z } from "zod";
import { db, fail, requireActive, type Context } from "@/server/core";
import { authorizeFinanceRead } from "@/server/workflow-access";
import {
  colomboDay, listInput, pageSize, sections, type FinancialDocument, type Line,
} from "@/lib/finance";
import { renderStatement } from "./finance-pdf";

export async function listLedger(businessId: string, form: FormData) {
  const { section, q, status, sort, page } = listInput.parse(Object.fromEntries(form));
  const today = colomboDay();
  const sources = {
    quotations: db`select id, request_id, number, total, 0 as paid, 0 as available,
      created_at as date, due_date::text, '' as reference,
      case when converted_to is not null then 'Invoiced'
        when due_date < ${today} then 'Expired' else 'Sent' end as status
      from quotation_totals where business_id=${businessId}`,
    invoices: db`select id, request_id, number, total, paid, outstanding-pending as available,
      created_at as date, due_date::text, '' as reference,
      case when outstanding=0 then 'Paid' when due_date < ${today} then 'Overdue'
        when paid>0 then 'Part paid' else 'Open' end as status
      from invoice_totals where business_id=${businessId}`,
    payments: db`select p.id, i.request_id, i.number, p.amount as total, 0 as paid, 0 as available,
      p.paid_at::text as date, p.method, p.reference, p.receipt_id,
      case when p.verified_at is not null then 'Verified'
        when p.rejected_at is not null then 'Rejected' else 'Pending' end as status
      from payments p join invoices i on i.id=p.invoice_id and i.business_id=p.business_id
      where p.business_id=${businessId}`,
  };
  const order = {
    newest: db`s.date desc`, oldest: db`s.date asc`,
    highest: db`s.total desc`, lowest: db`s.total asc`,
  };
  return db`
    select s.id, s.number, s.request_id, s.date, s.status, s.reference,
      ${section === "payments" ? db`s.method, s.receipt_id` : db`s.due_date`},
      s.total::float8, s.paid::float8, s.available::float8,
      r.title, r.reference as request_reference, c.name, count(*) over()::int as row_count
    from (${sources[section]}) s
    join requests r on r.id=s.request_id and r.business_id=${businessId}
    join customers c on c.id=r.customer_id and c.business_id=r.business_id
    where (${!status} or s.status=${status}) and
      strpos(lower(concat_ws(' ', s.number, s.reference, r.reference, r.title, c.name, c.company)), lower(${q})) > 0
    order by ${order[sort]}, s.id desc limit ${pageSize} offset ${(page - 1) * pageSize}
  `;
}

export function ledgerOptions(businessId: string, form: FormData) {
  const section = z.enum(sections).parse(form.get("section"));
  if (section === "payments") {
    return db`select i.id, concat_ws(' · ', i.number, c.name, r.title) as label,
        (i.outstanding-i.pending)::float8 as available
      from invoice_totals i join requests r on r.id=i.request_id and r.business_id=i.business_id
      join customers c on c.id=r.customer_id and c.business_id=r.business_id
      where i.business_id=${businessId} and i.outstanding>i.pending order by i.created_at desc`;
  }
  return db`select r.id, concat_ws(' · ', r.reference, c.name, r.title) as label
    from requests r join customers c on c.id=r.customer_id and c.business_id=r.business_id
    where r.business_id=${businessId} and r.status <> 'cancelled' order by r.created_at desc`;
}

interface Target {
  businessId: string;
  requestId: string;
  ledger: "quotations" | "invoices";
  id: string;
}

export async function readDocument(sql: ISql, target: Target): Promise<FinancialDocument> {
  const { ledger, id, businessId, requestId } = target;
  const source = ledger === "invoices" ? sql`invoice_totals` : sql`quotation_totals`;
  const [row] = await sql<Omit<FinancialDocument, "items" | "ledger">[]>`
    select d.id, d.request_id, d.number, d.created_at, d.notes, d.due_date::text,
      d.tax::float8, d.discount::float8, ${ledger === "invoices" ? sql`d.paid::float8` : sql`0`} as paid,
      r.title as request_title, r.reference as request_reference, c.name, c.email, c.company,
      b.name as business, b.address, b.phone, b.email as business_email
    from ${source} d join businesses b on d.business_id=b.id
    join requests r on r.business_id=d.business_id and r.id=d.request_id
    join customers c on c.id=r.customer_id and c.business_id=r.business_id
    where d.id=${id} and d.business_id=${businessId} and d.request_id=${requestId}
  `;
  if (!row) fail("Document not found", 404);
  const lineSource = ledger === "invoices"
    ? sql`invoice_items where invoice_id=${id}`
    : sql`quotation_items where quotation_id=${id}`;
  const items = await sql<Line[]>`select description, quantity, unit_price::float8
    from ${lineSource} and business_id=${businessId} order by id`;
  return { ...row, ledger, items };
}

export const documentAddress = z.object({
  id: z.uuid(), request_id: z.uuid(), ledger: z.enum(["quotations", "invoices"]),
});

export async function customerRecords(ctx: Context, action: "documents" | "pdf", form: FormData) {
  const requestId = z.uuid().parse(form.get("request_id"));
  const token = z.string().max(512).nullish().parse(form.get("token")) || undefined;
  const { business_id: businessId } = await authorizeFinanceRead(db, ctx, requestId, token);
  await requireActive(businessId);
  if (action === "documents") {
    return db`select id, 'quotations' as ledger, request_id, number, created_at from quotations
        where business_id=${businessId} and request_id=${requestId}
      union all
      select id, 'invoices' as ledger, request_id, number, created_at from invoices
        where business_id=${businessId} and request_id=${requestId}
      order by created_at desc`;
  }
  const { ledger, id } = documentAddress.parse(Object.fromEntries(form));
  return renderStatement(await readDocument(db, { ledger, id, businessId, requestId }));
}
