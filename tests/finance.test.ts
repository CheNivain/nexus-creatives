import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { createDocument, recordPayment, totals, type FinancialDocument } from "../src/lib/finance";
import { renderStatement } from "../src/server/finance-pdf";

const document: FinancialDocument = {
  id: randomUUID(), request_id: randomUUID(), ledger: "quotations", number: "QT-2026-001",
  items: [{ description: "CMYK business cards", quantity: 250, unit_price: 5.25 }],
  tax: 18, discount: 50, due_date: "2026-10-01", notes: "Delivery included.",
  name: "Kavindi", company: "Flowers", email: "customer@example.test",
  created_at: "2026-09-10", request_title: "Autumn campaign", request_reference: "NC-2026-1000",
  business: "Ceylon Print", business_email: "studio@example.test", address: "Colombo",
  phone: "+94112223333", paid: 0,
};

test("discount precedes percentage tax and cents are rounded once", () => {
  assert.deepEqual(totals(document.items, 50, 18), { subtotal: 1312.5, taxAmount: 227.25, total: 1489.75 });
  assert.equal(totals([{ description: "Tag", quantity: 3, unit_price: 0.05 }], 0, 10).total, 0.17);
  assert.equal(totals([{ description: "Tag", quantity: 3, unit_price: 0.1 }], 0, 0).total, 0.3);
});

test("financial validators reject negative amounts, excess precision and empty orders", () => {
  assert.ok(createDocument.safeParse(document).success);
  for (const mutation of [{ items: [] }, { discount: -1 }, { discount: 1312.5 }, { tax: 101 }, { tax: 0.001 }]) {
    assert.equal(createDocument.safeParse({ ...document, ...mutation }).success, false);
  }
  const payment = { invoice_id: document.id, paid_at: "2026-09-12", method: "transfer", reference: "" };
  for (const amount of [-1, 0, 0.001, 2_000_000_001]) {
    assert.equal(recordPayment.safeParse({ ...payment, amount }).success, false);
  }
});

test("PDF export supports multiple pages of long items and safe filenames", async () => {
  const response = await renderStatement({
    ...document, number: "Q-001\r\n", name: "Kavindi · කොළඹ",
    items: Array.from({ length: 50 }, () => ({ ...document.items[0], description: "Packaging ".repeat(17) })),
  });
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.equal(response.headers.get("content-disposition"), 'attachment; filename="Q-001--.pdf"');
  const pdf = await PDFDocument.load(await response.arrayBuffer());
  assert.ok(pdf.getPageCount() > 1);
});
