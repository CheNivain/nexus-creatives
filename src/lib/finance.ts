import { z } from "zod";

export const sections = ["quotations", "invoices", "payments"] as const;
export type Section = typeof sections[number];
export type Ledger = Exclude<Section, "payments">;
export const methods = { cash: "Cash", transfer: "Bank transfer", card: "Card", other: "Other" };
export const pageSize = 10;

export const lineSchema = z.object({
  description: z.string().trim().min(1, "Add a description for each item").max(180),
  quantity: z.int().min(1).max(10_000_000),
  unit_price: z.number().min(0).max(999_999_999).multipleOf(0.01),
});

export type Line = z.infer<typeof lineSchema>;

const cents = (n: number) => Math.round(n * 100);

/** LKR discount before percentage tax. Round once per document, in cents. */
export function totals(items: Line[], discount: number, tax: number) {
  const before = items.reduce((sum, { quantity, unit_price }) => sum + quantity * cents(unit_price), 0);
  const net = before - cents(discount);
  const vat = Math.round(net * cents(tax) / 10_000);
  return { subtotal: before / 100, taxAmount: vat / 100, total: (net + vat) / 100 };
}

export const createDocument = z.object({
  ledger: z.enum(["quotations", "invoices"]),
  request_id: z.uuid("Choose a request"),
  items: z.array(lineSchema).min(1).max(50),
  discount: z.number().min(0).max(999_999_999).multipleOf(0.01),
  tax: z.number().min(0).max(100).multipleOf(0.01),
  notes: z.string().trim().max(1000),
  due_date: z.iso.date(),
  quotation_id: z.uuid().optional(),
}).superRefine((doc, ctx) => {
  const { subtotal, total } = totals(doc.items, doc.discount, doc.tax);
  if (total <= 0 || subtotal > 999_999_999) {
    ctx.addIssue({ code: "custom", message: "Subtotal must exceed the discount and be below LKR 1 billion." });
  }
  if (doc.quotation_id && doc.ledger !== "invoices") {
    ctx.addIssue({ code: "custom", message: "Only invoices can reference a quotation." });
  }
});
export type CreateDocument = z.infer<typeof createDocument>;

export const recordPayment = z.object({
  invoice_id: z.uuid("Choose an invoice"),
  amount: z.number().positive("Enter a payment amount").max(2_000_000_000).multipleOf(0.01),
  method: z.enum(["cash", "transfer", "card", "other"]),
  reference: z.string().trim().max(160),
  paid_at: z.iso.date(),
});
export type RecordPayment = z.infer<typeof recordPayment>;

export interface FinancialDocument extends CreateDocument {
  id: string;
  number: string;
  created_at: string;
  request_title: string;
  request_reference: string;
  name: string;
  email: string;
  company: string | null;
  business: string;
  business_email: string;
  address: string;
  phone: string;
  paid: number;
}

export function currency(value: number) {
  return "LKR " + value.toLocaleString("en-LK", { maximumFractionDigits: 2 });
}

export function colomboDay(offset = 0) {
  return new Date(Date.now() + (offset * 1440 + 330) * 60_000).toISOString().slice(0, 10);
}

export function localDate(value: string) {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Colombo",
  });
}

export const listInput = z.object({
  section: z.enum(sections),
  q: z.string().trim().max(150),
  status: z.string().max(30),
  sort: z.enum(["newest", "oldest", "highest", "lowest"]),
  page: z.coerce.number().int().positive().max(1_000_000),
});

export type ListInput = z.infer<typeof listInput>;
export interface AccountRow {
  id: string;
  number: string;
  request_id: string;
  request_reference: string;
  title: string;
  name: string;
  total: number;
  paid: number;
  available: number;
  date: string;
  due_date?: string;
  method?: keyof typeof methods;
  reference?: string;
  status: string;
  receipt_id?: string;
  row_count: number;
}

export interface Option {
  id: string;
  label: string;
  available?: number;
}

export interface DocumentLink {
  id: string;
  request_id: string;
  ledger: Ledger;
  number: string;
}

export interface AnalyticsData {
  customers: { id: string; name: string }[];
  designers: { id: string; name: string }[];
  categories: string[];
  requests: number;
  active: number;
  overdue: number;
  completed: number;
  revenue: number;
  outstanding: number;
  turnaround: number | null;
  revisions: number | null;
  series: { date: string; requests: number; completed: number }[];
  statuses: { status: keyof typeof import("./workflow").STATUS_LABELS; count: number }[];
  workload: { id: string; name: string; active: number; overdue: number; pending: number; changes: number }[];
}
