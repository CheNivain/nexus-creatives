import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { PDFDocument } from "pdf-lib";
import { APPROVAL_STATEMENT } from "../../src/lib/workflow";
import { denied, details, fitsViewport, post, test } from "./support";
import { addStaff, createWorkspace, mailLink } from "./workspace";

async function flyer() {
  const pdf = await PDFDocument.create();
  for (const side of ["Front", "Back"]) {
    pdf.addPage([420, 595]).drawText("Open day — " + side, { x: 50, y: 480 });
  }
  return {
    name: "flyer.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  };
}

test("two competing approvals serialize and changed print specs require fresh consent", async ({
  actor,
  page: owner,
}) => {
  const guest = await actor({ viewport: { width: 360, height: 800 } });
  const designer = await actor();
  const slug = "frost-" + randomUUID().slice(0, 8);
  const email = `school-${slug}@example.test`;
  const localInbox = await guest.goto("/dev/inbox");
  expect(
    localInbox?.status(),
    "Run against the local demo with its test inbox",
  ).toBe(200);
  await createWorkspace(owner, slug);
  await addStaff(owner, designer, "designer", slug);
  const { id: business_id } = await (
    await post(guest, "public/business", { slug })
  ).json();

  const file = await flyer();
  const submission = {
    business_id,
    email,
    name: "Nisha Dias",
    mobile: "+94770000001",
    category: "Flyers",
    title: "Open day flyers",
    brief: "Duplex print on heavy card.",
    specs: JSON.stringify({
      kind: "artwork",
      quantity: 10,
      unit: "mm",
      fulfilment: "collection",
    }),
  };
  await denied(
    await post(guest, "workflow/submit", {
      ...submission,
      files: { ...file, buffer: Buffer.from("Not a PDF.") },
    }),
    400,
    415,
    422,
  );
  const submitted = await post(guest, "workflow/submit", {
    ...submission,
    files: file,
  });
  expect(submitted.ok()).toBeTruthy();
  const { id } = await submitted.json();
  const initial = await details(owner, { id });
  const assigned = await post(owner, "workflow/assign", {
    id,
    revision: initial.request.revision,
    designer_id: initial.designers[0].id,
  });
  expect(assigned.ok()).toBeTruthy();
  async function submitProof() {
    const { request } = await details(designer, { id });
    const result = await post(designer, "workflow/artwork", {
      id,
      revision: request.revision,
      file,
    });
    expect(result.ok()).toBeTruthy();
  }
  await submitProof();

  const path = await mailLink(guest, email, "/track/");
  const token = path.split("/").at(-1)!;
  await guest.goto(path);
  await expect(
    guest.getByRole("img", { name: "flyer.pdf, page 1" }),
  ).toBeVisible();
  await guest.getByTitle("Next page").click();
  await expect(
    guest.getByRole("img", { name: "flyer.pdf, page 2" }),
  ).toBeVisible();
  await fitsViewport(guest);

  const first = await details(guest, { token });
  const consent = {
    token,
    revision: first.request.revision,
    version_id: first.versions[0].id,
    statement: APPROVAL_STATEMENT,
  };
  const responses = await Promise.all([
    post(guest, "workflow/approve", consent),
    post(guest, "workflow/approve", consent),
  ]);
  expect(responses.map((r) => r.status()).sort()).toEqual([200, 409]);

  const approved = await details(owner, { id });
  expect(approved.approvals).toHaveLength(1);
  const change = await post(owner, "workflow/specs", {
    id,
    revision: approved.request.revision,
    specs: JSON.stringify({ ...approved.request.specs, quantity: 200 }),
  });
  expect(change.ok()).toBeTruthy();
  const invalidated = await details(owner, { id });
  expect(invalidated.request.status).toBe("changes");
  expect(invalidated.approvals[0].specs.quantity).toBe(10);
  await denied(
    await post(owner, "workflow/transition", {
      id,
      revision: invalidated.request.revision,
      status: "production",
    }),
    403,
    409,
  );

  // Identical artwork bytes still need version 2 and a second approval.
  await submitProof();
  const second = await details(guest, { token });
  expect(second.request.status).toBe("pending");
  expect(second.versions[0].number).toBe(2);
  expect(second.versions[0].file_id).not.toBe(first.versions[0].file_id);
  const reapproval = await post(guest, "workflow/approve", {
    ...consent,
    revision: second.request.revision,
    version_id: second.versions[0].id,
  });
  expect(reapproval.ok()).toBeTruthy();
  const verified = await details(owner, { id });
  expect(verified.approvals.map((a) => a.specs.quantity)).toEqual([200, 10]);
  expect(verified.approvals[0].checksum).toEqual(
    verified.approvals[1].checksum,
  );
});
