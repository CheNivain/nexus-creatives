import {
  colomboDay,
  listInput,
  pageSize,
  totals,
  type AccountRow,
  type CreateDocument,
  type FinancialDocument,
  type RecordPayment,
} from "@/lib/finance";

export interface PilotDocument extends CreateDocument {
  id: string;
  business_id: string;
  number: string;
  created_at: string;
}
export interface PilotPayment extends RecordPayment {
  id: string;
  business_id: string;
  created_at: string;
  receipt_id?: string;
  verified_at?: string;
  verified_by?: string;
  rejected_at?: string;
  rejected_by?: string;
}

export interface Books {
  documents: PilotDocument[];
  payments: PilotPayment[];
}

const cents = (value: number) => Math.round(value * 100);

/** Aggregate in integer cents. Pending payments reserve balance until reviewed. */
export function ledger(data: Books, businessId: string) {
  const documents = data.documents.filter((d) => d.business_id === businessId);
  const payments = data.payments.filter((p) => p.business_id === businessId);
  const entries = new Map(documents.map((d) => [d.id, d]));
  const converted = new Set(
    documents.map((d) => d.quotation_id).filter(Boolean),
  );
  const verified = new Map<string, number>(),
    pending = new Map<string, number>();
  for (const p of payments) {
    if (p.rejected_at) continue;
    const pool = p.verified_at ? verified : pending;
    pool.set(p.invoice_id, (pool.get(p.invoice_id) || 0) + cents(p.amount));
  }
  const today = colomboDay();
  function balance(d: PilotDocument) {
    const { total } = totals(d.items, d.discount, d.tax);
    const paid = verified.get(d.id) || 0;
    const due = cents(total) - paid;
    const available = due - (pending.get(d.id) || 0);
    const overdue = d.due_date < today;
    const status =
      d.ledger === "quotations"
        ? converted.has(d.id)
          ? "Invoiced"
          : overdue
            ? "Expired"
            : "Sent"
        : due === 0
          ? "Paid"
          : overdue
            ? "Overdue"
            : paid > 0
              ? "Part paid"
              : "Open";
    return {
      total,
      paid: paid / 100,
      available: available / 100,
      outstanding: due / 100,
      status,
    };
  }
  function summary(requests?: Set<string>, from?: string) {
    let paid = 0,
      due = 0;
    for (const d of documents) {
      if (d.ledger !== "invoices" || (requests && !requests.has(d.request_id)))
        continue;
      const b = balance(d);
      due += cents(b.outstanding);
      paid += cents(b.paid);
    }
    if (from)
      paid = payments.reduce(
        (sum, p) =>
          sum + (p.verified_at && p.paid_at >= from ? cents(p.amount) : 0),
        0,
      );
    return { revenue: paid / 100, outstanding: due / 100 };
  }
  return { documents, payments, entries, converted, balance, summary };
}

export function financialSummary(data: Books, businessId: string) {
  return ledger(data, businessId).summary(
    undefined,
    colomboDay().slice(0, 7) + "-01",
  );
}

export type Ledger = ReturnType<typeof ledger>;
export type JobLabel = Pick<
  FinancialDocument,
  "request_title" | "request_reference" | "name" | "company"
>;

export function list(
  book: Ledger,
  form: FormData,
  labels: Map<string, JobLabel>,
) {
  const { section, q, status, sort, page } = listInput.parse(
    Object.fromEntries(form),
  );
  const rows: AccountRow[] = [];
  const search = q.toLowerCase();
  function push(
    d: PilotDocument,
    row: Pick<
      AccountRow,
      | "id"
      | "date"
      | "status"
      | "total"
      | "paid"
      | "available"
      | "method"
      | "receipt_id"
      | "reference"
      | "due_date"
    >,
  ) {
    if (status && row.status !== status) return;
    const label = labels.get(d.request_id);
    if (!label) return;
    const { request_title: title, request_reference, name, company } = label;
    if (
      ![d.number, row.reference, request_reference, title, name, company]
        .join(" ")
        .toLowerCase()
        .includes(search)
    )
      return;
    rows.push({
      ...row,
      number: d.number,
      request_id: d.request_id,
      title,
      request_reference,
      name,
      row_count: 0,
    });
  }
  if (section === "payments") {
    for (const p of book.payments) {
      const d = book.entries.get(p.invoice_id);
      if (d)
        push(d, {
          id: p.id,
          date: p.paid_at,
          total: p.amount,
          reference: p.reference,
          paid: 0,
          available: 0,
          method: p.method,
          receipt_id: p.receipt_id,
          status: p.verified_at
            ? "Verified"
            : p.rejected_at
              ? "Rejected"
              : "Pending",
        });
    }
  } else {
    for (const d of book.documents) {
      if (d.ledger !== section) continue;
      const { total, paid, available, status } = book.balance(d);
      push(d, {
        id: d.id,
        date: d.created_at,
        due_date: d.due_date,
        total,
        paid,
        available: section === "invoices" ? available : 0,
        status,
      });
    }
  }
  rows.sort(
    (a, b) =>
      (sort === "highest"
        ? b.total - a.total
        : sort === "lowest"
          ? a.total - b.total
          : sort === "oldest"
            ? a.date.localeCompare(b.date)
            : b.date.localeCompare(a.date)) || b.id.localeCompare(a.id),
  );
  return rows
    .slice((page - 1) * pageSize, page * pageSize)
    .map((r) => ({ ...r, row_count: rows.length }));
}
