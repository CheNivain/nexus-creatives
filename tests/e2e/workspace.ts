import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { fitsViewport, denied, post } from "./support";

export async function signUp(page: Page, name: string, email: string) {
  await page.goto("/register");
  await page.getByLabel("Full name").fill(name);
  await page.getByLabel("Email address").fill(email);
  await page
    .getByLabel("Password", { exact: true })
    .fill("T3st!" + randomUUID());
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/onboarding/);
}

export async function createWorkspace(owner: Page, slug: string) {
  await signUp(owner, "Tharushi Silva", `owner-${slug}@example.test`);
  await expect(owner.getByLabel("Contact email")).toHaveValue(
    `owner-${slug}@example.test`,
  );
  await owner.getByLabel("Business name").fill("Coast Press " + slug);
  await owner.locator('[name="slug"]').fill(slug);
  await owner.getByRole("button", { name: "Create workspace" }).click();
  await expect(owner).toHaveURL(/\/app(?:[?#]|$)/);
}

export async function brandWorkspace(owner: Page, slug: string) {
  await owner.goto("/app/settings");
  await expect(owner.locator('[name="slug"]')).toHaveValue(slug);
  await owner
    .getByLabel("Business description")
    .fill("Independent colour printing in Galle.");
  await owner.locator('[name="color"]').fill("#2149c0");
  await owner.getByRole("button", { name: "Save changes" }).click();
  await expect(
    owner.getByText("Changes saved.", { exact: true }),
  ).toBeVisible();
  await expect(owner.locator('[name="color"]')).toHaveValue("#2149c0");
  await expect(
    owner.getByRole("link", { name: "Download QR" }),
  ).toHaveAttribute("download", slug + "-portal.png");
  await expect(
    owner
      .getByRole("region", { name: "Share your portal" })
      .getByRole("link")
      .first(),
  ).toHaveAttribute("href", "/p/" + slug);
  await fitsViewport(owner);
}

// The local inbox stands in for external delivery. Use the **recipient's** browser
// so a staff session can never be mistaken for customer approval.
export async function inbox(page: Page, email: string) {
  await page.goto("/dev/inbox");
  return page.getByRole("article").filter({ hasText: email });
}

export async function mailLink(page: Page, email: string, route: string) {
  const received = await inbox(page, email);
  const link = received.locator(`a[href*="${route}"]`).first();
  await expect(link).toBeAttached();
  const href = new URL((await link.getAttribute("href"))!, page.url());
  return href.pathname + href.search;
}

export async function addStaff(
  owner: Page,
  member: Page,
  role: "designer" | "production",
  slug: string,
) {
  const email = role + "-" + slug + "@example.test";
  await owner.goto("/app/team");
  await owner.getByRole("button", { name: "Invite member" }).click();
  const modal = owner.getByRole("dialog");
  await modal.getByLabel("Email address").fill(email);
  await modal.getByLabel("Role").selectOption(role);
  await modal.getByRole("button", { name: "Send invitation" }).click();
  await expect(modal).toBeHidden();

  const path = await mailLink(member, email, "/invite?");
  const token = new URL(path, member.url()).searchParams.get("token")!;
  await denied(await post(owner, "manage/accept", { token }), 403);
  const registration = await post(member, "auth/register", {
    name: role === "designer" ? "Nimali Fernando" : "Sahan Perera",
    email,
    password: "Staff!" + randomUUID(),
  });
  expect(registration.ok()).toBeTruthy();
  await member.goto(path);
  await member.getByRole("button", { name: "Accept invitation" }).click();
  await expect(member).toHaveURL(/\/app/);
  await denied(await post(member, "manage/accept", { token }), 403);
}
