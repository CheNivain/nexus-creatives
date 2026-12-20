import type { TransactionSql } from "postgres";
import { randomUUID } from "node:crypto";
import type { Project } from "./seed-catalog";
import type { Status } from "../src/lib/workflow";

interface DocumentSeed {
  businessId: string;
  requestId: string;
  ownerId: string;
  project: Project;
  quantity: number;
  index: number;
  target: Status;
  quoted: Date;
  finished: Date;
  number: string;
}

export async function seedFinance(sql: TransactionSql, input: DocumentSeed) {
  const {
    businessId,
    requestId,
    ownerId,
    project,
    quantity,
    index,
    target,
    quoted,
    finished,
    number,
  } = input;
  const quote = randomUUID();
  const invoice = randomUUID();
  const tax = index % 4 === 2 ? 18 : 0;
  const discount = index % 3 === 1 ? 500 : 0;
  const setup = 1250 + 250 * (index % 6);
  const total =
    ((project.unitPrice * quantity + setup - discount) * (100 + tax)) / 100;
  const notes =
    "Price includes design setup and finishing. Please quote the document number with bank transfers.";
  const items = [
    {
      description: project.category + " · " + project.material,
      quantity,
      unit_price: project.unitPrice,
    },
    { description: "Design and prepress", quantity: 1, unit_price: setup },
  ];
  const fields = {
    business_id: businessId,
    request_id: requestId,
    discount,
    tax,
    notes,
  };
  const due = (date: Date) =>
    new Date(date.getTime() + 14 * 86_400_000).toISOString().slice(0, 10);

  await sql`insert into quotations ${sql({ ...fields, id: quote, number: "QT-" + number, due_date: due(quoted), created_at: quoted })}`;
  await sql`insert into quotation_items ${sql(items.map((item) => ({ ...item, business_id: businessId, quotation_id: quote })))}`;
  if (
    !["approved", "production", "ready", "delivery", "completed"].includes(
      target,
    )
  )
    return;

  const date = (ratio: number) =>
    new Date(
      quoted.getTime() + (finished.getTime() - quoted.getTime()) * ratio,
    );
  const issued = date(0.35);
  await sql`insert into invoices ${sql({ ...fields, id: invoice, quotation_id: quote, number: "INV-" + number, due_date: due(issued), created_at: issued })}`;
  await sql`insert into invoice_items ${sql(items.map((item) => ({ ...item, business_id: businessId, invoice_id: invoice })))}`;
  if (target === "approved") return;

  async function payment(amount: number, advance: boolean, verify: boolean) {
    const when = date(advance ? 0.46 : 0.96);
    await sql`insert into payments ${sql({
      business_id: businessId,
      invoice_id: invoice,
      amount,
      method: index % 3 === 1 ? "cash" : "transfer",
      reference: (advance ? "ADV-" : "BAL-") + number,
      paid_at: when.toISOString().slice(0, 10),
      created_at: when,
      verified_at: verify ? date(advance ? 0.48 : 0.98) : null,
      verified_by: verify ? ownerId : null,
    })}`;
  }
  const advance = Math.floor(total / 200) * 100;
  await payment(advance, true, true);
  if (target === "completed" || target === "ready")
    await payment(total - advance, false, target === "completed");
}
