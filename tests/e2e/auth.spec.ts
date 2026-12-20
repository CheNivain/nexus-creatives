import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { denied, post, test } from "./support";
import { mailLink } from "./workspace";

test("email recovery is single-use and revokes previous credentials and sessions", async ({
  page,
  actor,
}) => {
  const slug = "test-" + randomUUID().slice(0, 12);
  const email = slug + "@example.test";
  const password = "First1!" + randomUUID();
  const replacement = "Reset2!" + randomUUID();
  const localInbox = await page.goto("/dev/inbox");
  expect(
    localInbox?.status(),
    "Run against the local demo with its test inbox",
  ).toBe(200);

  const registered = await post(page, "auth/register", {
    name: "Sanjana Perera",
    email,
    password,
  });
  expect(registered.ok()).toBeTruthy();
  const created = await post(page, "manage/create", {
    name: "Serendib Press",
    slug,
    email,
    color: "#103020",
    services: JSON.stringify(["Cards"]),
  });
  expect(created.ok()).toBeTruthy();
  expect((await post(page, "manage/team", {})).ok()).toBeTruthy();
  await denied(await post(page, "manage/platform", {}), 403);
  await denied(
    await page.request.post("/api/manage/team", { multipart: {} }),
    403,
  );

  const other = await actor();
  await other.goto("/login");
  const unknown = await post(other, "auth/forgot", {
    email: "unknown-" + email,
  });
  const known = await post(other, "auth/forgot", { email });
  expect(known.ok()).toBeTruthy();
  expect(unknown.status()).toEqual(known.status());
  expect(await unknown.json()).toEqual(await known.json());
  const reset = await mailLink(other, email, "/reset?");
  const token = new URL(reset, other.url()).searchParams.get("token")!;
  expect(token.length).toBeGreaterThanOrEqual(32);
  await denied(
    await post(other, "auth/reset", {
      token: randomUUID(),
      password: replacement,
    }),
    400,
    403,
    410,
  );
  expect(
    (await post(other, "auth/reset", { token, password: replacement })).ok(),
  ).toBeTruthy();
  await denied(
    await post(other, "auth/reset", { token, password }),
    400,
    403,
    410,
  );
  await denied(await post(page, "manage/team", {}), 401, 403);
  await denied(
    await post(page, "auth/login", { email, password }),
    400,
    401,
    403,
  );

  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(replacement);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/app/);
  expect((await post(page, "manage/team", {})).ok()).toBeTruthy();
  expect((await post(page, "auth/logout", {})).ok()).toBeTruthy();
  await denied(await post(page, "manage/team", {}), 401, 403);
});
