import { expect, type Page } from "@playwright/test";
import { artwork, fitsViewport, reference } from "./support";

export async function submitRequest(guest: Page, slug: string, email: string) {
  await guest.goto("/p/" + slug);
  await expect(
    guest.getByText("Independent colour printing in Galle."),
  ).toBeVisible();
  await fitsViewport(guest);
  await guest
    .getByText(/I need a design created/i)
    .first()
    .click();
  await guest.locator('[name="name"]').fill("Anjali Jayasuriya");
  await guest.locator('[name="email"]').fill(email);
  await guest.locator('[name="mobile"]').fill("+94 77 555 0123");
  await guest.locator('[name="title"]').fill("Coffee tasting labels");
  await guest.locator('[name="category"]').selectOption("Labels");
  await guest
    .locator('[name="brief"]')
    .fill("Matte blue labels for a new single origin coffee.");
  await guest.locator('[name="specs.quantity"]').fill("500");
  await guest.locator('input[type="file"]').setInputFiles(reference);
  await fitsViewport(guest);
  const request = guest.waitForResponse("**/api/workflow/submit");
  await guest.getByRole("button", { name: "Submit request" }).click();
  const result = await request;
  expect(result.ok()).toBeTruthy();
  const data: { id: string; reference: string; token: string } =
    await result.json();
  expect(data.reference).toMatch(/^NC-\d{4}-\d+$/);
  await expect(guest.getByText(data.reference).first()).toBeVisible();
  return data;
}

export async function assignDesigner(owner: Page, id: string) {
  await owner.goto("/app");
  await expect(owner.getByText("Coffee tasting labels").first()).toBeVisible();
  await owner.goto("/app/requests/" + id);
  await owner
    .getByRole("combobox", { name: "Designer", exact: true })
    .selectOption({ label: "Nimali Fernando" });
  const assign = owner.waitForResponse("**/api/workflow/assign");
  await owner.getByRole("button", { name: "Assign designer" }).click();
  expect((await assign).ok()).toBeTruthy();
}

export async function upload(designer: Page, id: string, version: 1 | 2) {
  await designer.goto("/app/requests/" + id);
  await designer.getByRole("button", { name: "Upload artwork" }).click();
  const modal = designer.getByRole("dialog");
  await modal.locator('input[type="file"]').setInputFiles(artwork(version));
  const submission = designer.waitForResponse("**/api/workflow/artwork");
  await modal.getByRole("button", { name: "Send for review" }).click();
  expect((await submission).ok()).toBeTruthy();
  await expect(modal).toBeHidden();
}

export async function requestChanges(guest: Page, feedback: string) {
  await guest.getByRole("button", { name: "Request changes" }).click();
  const modal = guest.getByRole("dialog");
  await modal.getByLabel("Feedback").fill(feedback);
  const revision = guest.waitForResponse("**/api/workflow/revise");
  await modal.getByRole("button", { name: "Send feedback" }).click();
  expect((await revision).ok()).toBeTruthy();
  await expect(modal).toBeHidden();
}

export async function approve(guest: Page) {
  await guest.getByRole("button", { name: "Approve for production" }).click();
  const modal = guest.getByRole("dialog");
  const confirm = modal.getByRole("button", { name: "Confirm approval" });
  await expect(confirm).toBeDisabled();
  await modal.getByRole("checkbox").check();
  const approved = guest.waitForResponse("**/api/workflow/approve");
  await confirm.click();
  expect((await approved).ok()).toBeTruthy();
  await expect(modal).toBeHidden();
}
