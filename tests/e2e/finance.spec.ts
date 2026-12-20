import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { colomboDay } from "../../src/lib/finance";
import {
  checkDownload,
  checkPdf,
  denied,
  fitsViewport,
  post,
  reference,
  test,
} from "./support";
import { createWorkspace, mailLink } from "./workspace";

test("a quote becomes an invoice and only verified payments settle its balance", async ({
  actor,
  page: owner,
}) => {
  const guest = await actor();
  const inbox = await guest.goto("/dev/inbox");
  expect(inbox?.status()).toBe(200);
  const slug = "accounts-" + randomUUID().slice(0, 8);
  const email = slug + "@example.test";
  await createWorkspace(owner, slug);
  const { id: business_id } = await (
    await post(guest, "public/business", { slug })
  ).json();
  const initial = await post(guest, "workflow/submit", {
    business_id,
    email,
    name: "Aruni",
    mobile: "+94778124567",
    category: "Flyers",
    title: "Flyer run",
    brief: "Two-sided A5",
    specs: JSON.stringify({
      kind: "design",
      quantity: 10,
      unit: "mm",
      fulfilment: "collection",
    }),
  });
  expect(initial.status()).toBe(200);
  const { id: request_id, token: tracking } = await initial.json();

  const modal = owner.getByRole("dialog");
  async function save(label: string, endpoint: string) {
    const response = owner.waitForResponse("**/api/finance/" + endpoint);
    await modal.getByRole("button", { name: label, exact: true }).click();
    const result = await response;
    expect(result.status()).toBe(200);
    await expect(modal).toBeHidden();
    return result.json();
  }

  await owner.goto("/app/quotations");
  await owner.getByRole("button", { name: "New quotation" }).click();
  await modal.locator('[name="request"]').selectOption(request_id);
  await modal.getByLabel("Description").fill("Full colour A5");
  await modal.getByLabel("Qty").fill("10");
  await modal.getByLabel("Unit price (LKR)").fill("100");
  await modal.getByLabel("Discount (LKR)").fill("100");
  await modal.getByLabel("Tax (%)").fill("10");
  const quote = await save("Send quotation", "issue");
  await owner.getByRole("button", { name: "Convert" }).click();
  await expect(modal.getByLabel("Description")).toHaveValue("Full colour A5");
  const invoice = await save("Send invoice", "issue");
  await expect(owner.locator("table").getByText("Invoiced", { exact: true })).toBeVisible();
  const token = (await mailLink(guest, email, "/track/")).split("/").at(-1)!;
  for (const [ledger, id] of [
    ["quotations", quote.id],
    ["invoices", invoice.id],
  ]) {
    const target = { request_id, ledger, id };
    await denied(
      await post(guest, "finance/pdf", { ...target, token: tracking }),
      403,
      404,
    );
    const pdf = await post(guest, "finance/pdf", { ...target, token });
    expect(pdf.status()).toBe(200);
    await checkPdf(await pdf.body());
  }

  await owner.goto("/app/invoices");
  await owner.getByRole("button", { name: "Record payment" }).click();
  await modal.getByLabel("Amount (LKR)").fill("400");
  await modal.locator('input[type="file"]').setInputFiles(reference);
  const payment = await save("Record payment", "record");
  const filter = {
    section: "invoices",
    status: "",
    q: "",
    page: 1,
    sort: "newest",
  };
  async function balance() {
    const query = await post(owner, "finance/list", filter);
    expect(query.status()).toBe(200);
    return (await query.json())[0];
  }
  expect(await balance()).toMatchObject({
    total: 990,
    paid: 0,
    available: 590,
    status: "Open",
  });
  await denied(
    await post(guest, "finance/review", { id: payment.id, decision: "verify" }),
    403,
  );
  await denied(await post(guest, "finance/receipt", { id: payment.id }), 403);
  const receipt = await post(owner, "finance/receipt", { id: payment.id });
  await checkDownload(owner, (await receipt.json()).url, reference);

  await owner.goto("/app/payments");
  await owner.getByRole("button", { name: "Review", exact: true }).click();
  await save("Verify payment", "review");
  expect(await balance()).toMatchObject({
    paid: 400,
    available: 590,
    status: "Part paid",
  });
  await denied(
    await post(owner, "finance/review", { id: payment.id, decision: "verify" }),
    409,
  );
  const settle = {
    operation: randomUUID(),
    data: JSON.stringify({
      invoice_id: invoice.id,
      amount: 590,
      method: "cash",
      reference: "Collected",
      paid_at: colomboDay(),
    }),
  };
  expect((await post(owner, "finance/record", settle)).status()).toBe(200);
  expect((await post(owner, "finance/record", settle)).status()).toBe(200);
  await denied(
    await post(owner, "finance/record", { ...settle, operation: randomUUID() }),
    409,
  );
  expect(
    (
      await post(owner, "finance/review", {
        id: settle.operation,
        decision: "verify",
      })
    ).status(),
  ).toBe(200);
  expect(await balance()).toMatchObject({
    paid: 990,
    available: 0,
    status: "Paid",
  });

  await owner.setViewportSize({ width: 390, height: 844 });
  await owner.goto("/app/invoices");
  await expect(owner.locator("table").getByText("Paid", { exact: true })).toBeVisible();
  await fitsViewport(owner);
  const metrics = await post(owner, "finance/analytics", {
    from: colomboDay(-1),
    to: colomboDay(),
    customer: "",
    designer: "",
    status: "",
    category: "Flyers",
  });
  expect(await metrics.json()).toMatchObject({
    requests: 1,
    revenue: 990,
    outstanding: 0,
  });
});
