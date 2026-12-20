import { randomUUID } from "node:crypto";
import { expect } from "@playwright/test";
import { APPROVAL_STATEMENT } from "../../src/lib/workflow";
import {
  artwork,
  checkDownload,
  checkPdf,
  denied,
  details,
  fitsViewport,
  post,
  test,
  reference,
} from "./support";
import {
  addStaff,
  brandWorkspace,
  createWorkspace,
  inbox,
  mailLink,
} from "./workspace";
import {
  approve,
  assignDesigner,
  requestChanges,
  submitRequest,
  upload,
} from "./proof";

test("only the customer's latest approved design reaches production", async ({
  actor,
  page: owner,
  baseURL,
}) => {
  // Every run uses independent accounts and an isolated business on the demo database.
  const localInbox = await owner.request.get("/dev/inbox");
  expect(
    localInbox.status(),
    "Run against the local demo with its test inbox",
  ).toBe(200);
  const guest = await actor({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const designer = await actor();
  const production = await actor();
  const outsider = await actor();

  const slug = "coast-" + randomUUID().slice(0, 8);
  const email = `anjali-${slug}@example.test`;
  await test.step("Register, customize the portal and accept role-specific invitations", async () => {
    await createWorkspace(owner, slug);
    await brandWorkspace(owner, slug);
    await addStaff(owner, designer, "designer", slug);
    await addStaff(owner, production, "production", slug);
  });

  const { id, token: trackingToken } =
    await test.step("Use a phone to submit a guest request and attach a reference", () =>
      submitRequest(guest, slug, email));

  await test.step("Check the status-only link and assign a designer from the dashboard", async () => {
    const tracking = await details(guest, { token: trackingToken });
    expect(tracking.role).toBe("tracking");
    expect(tracking.attachments).toHaveLength(0);
    await denied(await post(guest, "workflow/detail", { id }), 401, 403, 404);
    await assignDesigner(owner, id);
    const assigned = await details(designer, { id });
    expect(assigned.request.status).toBe("assigned");
    await checkDownload(designer, assigned.attachments[0].url, reference);
    await denied(await post(production, "workflow/detail", { id }), 403, 404);
  });

  const feedback = "Please increase the contrast on the roast name.";
  const first =
    await test.step("Review version 1, check access controls and request a revision", async () => {
      await upload(designer, id, 1);
      const path = await mailLink(guest, email, "/track/");
      await guest.goto(path);
      const token = path.split("/").at(-1)!;
      const pending = await details(guest, { token });
      expect(pending.request.status).toBe("pending");
      expect(pending.role).toBe("guest");
      const version = pending.versions[0];
      expect(version.number).toBe(1);
      const revision = pending.request.revision;
      const attempt = {
        revision,
        version_id: version.id,
        statement: APPROVAL_STATEMENT,
      };
      await denied(
        await post(owner, "workflow/transition", {
          id,
          revision,
          status: "production",
        }),
        403,
        409,
      );
      await denied(
        await post(designer, "workflow/approve", { token, ...attempt }),
        403,
        404,
      );
      await denied(
        await post(guest, "workflow/approve", {
          token: trackingToken,
          ...attempt,
        }),
        403,
        404,
      );
      await denied(
        await post(guest, "workflow/revise", {
          token,
          revision,
          version_id: version.id,
          message: " ",
        }),
        400,
        422,
      );
      await expect(guest.getByAltText("tide-1.jpg, version 1")).toBeVisible();
      await guest.getByTitle("Zoom in").click();
      await expect(guest.getByText("125%")).toBeVisible();
      await guest.getByTitle("Fit to screen").click();
      await fitsViewport(guest);
      await requestChanges(guest, feedback);

      const returned = await details(designer, { id });
      expect(returned.request.status).toBe("changes");
      expect(returned.events).toContainEqual(
        expect.objectContaining({ kind: "revision", message: feedback }),
      );
      return version;
    });

  const final =
    await test.step("Compare both files, reject stale approvals and authorize version 2", async () => {
      await upload(designer, id, 2);
      const path = await mailLink(guest, email, "/track/");
      await guest.goto(path);
      const token = path.split("/").at(-1)!;
      const pending = await details(guest, { token });
      const [second, original] = pending.versions;
      expect(second.number).toBe(2);
      expect(original.id).toBe(first.id);
      expect(original.file_id).toBe(first.file_id);
      await checkDownload(guest, original.file.url, artwork(1));
      const checksum = await checkDownload(guest, second.file.url, artwork(2));
      expect(checksum).not.toBe(first.file.checksum);

      await guest.getByTitle("Compare versions").click();
      await expect(guest.getByAltText("tide-1.jpg, version 1")).toBeVisible();
      await expect(guest.getByAltText("tide-2.jpg, version 2")).toBeVisible();
      await fitsViewport(guest);
      await guest.getByTitle("Compare versions").click();
      const attempt = {
        token,
        revision: pending.request.revision,
        statement: APPROVAL_STATEMENT,
      };
      // The request revision is current. Only the artwork version is obsolete.
      await denied(
        await post(guest, "workflow/approve", {
          ...attempt,
          version_id: first.id,
        }),
        409,
      );
      await denied(
        await post(guest, "workflow/approve", {
          ...attempt,
          version_id: second.id,
          statement: "",
        }),
        400,
        422,
      );
      await approve(guest);

      const record = await details(guest, { token });
      expect(record.request.status).toBe("approved");
      expect(record.approvals).toHaveLength(1);
      expect(record.approvals[0]).toMatchObject({
        version_id: second.id,
        file_id: second.file_id,
        checksum,
        customer_email: email,
        statement: APPROVAL_STATEMENT,
        specs: second.specs,
      });
      await denied(
        await post(guest, "workflow/approve", {
          ...attempt,
          version_id: second.id,
        }),
        409,
      );
      const approval_id = record.approvals[0].id;
      const pdf = await post(guest, "workflow/approval-pdf", {
        token,
        approval_id,
      });
      expect(pdf.status()).toBe(200);
      await checkPdf(await pdf.body());
      return { second, token, approval_id };
    });

  await test.step("Produce the exact approved bytes, prepare for collection, and complete", async () => {
    await production.goto("/app/requests/" + id);
    const job = await details(production, { id });
    expect(job.versions.map((v) => v.file_id)).toEqual([final.second.file_id]);
    await checkDownload(production, job.versions[0].file.url, artwork(2));
    for (const [name, status] of [
      ["Start production", "production"],
      ["Mark ready for collection", "ready"],
      ["Complete order", "completed"],
    ]) {
      const saved = production.waitForResponse("**/api/workflow/transition");
      await production.getByRole("button", { name }).click();
      expect((await saved).ok()).toBeTruthy();
      expect(
        (await details(guest, { token: final.token })).request.status,
      ).toBe(status);
    }
    const messages = await inbox(guest, email);
    for (const subject of [
      /production/i,
      /ready for collection/i,
      /completed/i,
    ]) {
      await expect(messages.filter({ hasText: subject }).first()).toBeVisible();
    }
  });

  await test.step("Isolate private records, files and approval PDFs, then revoke guest links", async () => {
    await createWorkspace(outsider, "other-" + slug);
    await denied(await post(outsider, "workflow/detail", { id }), 403, 404);
    await denied(
      await post(outsider, "workflow/approval-pdf", {
        id,
        approval_id: final.approval_id,
      }),
      403,
      404,
    );
    const privateUrl = new URL(final.second.file.url, baseURL);
    await denied(
      await outsider.request.get(privateUrl.pathname),
      401,
      403,
      404,
    );
    const forged = new URL(privateUrl);
    forged.searchParams.set("expires", String(Date.now() + 86_400_000));
    await denied(await outsider.request.get(forged.href), 403);
    forged.search = privateUrl.search;
    forged.pathname = forged.pathname.replace(
      final.second.file_id,
      first.file_id,
    );
    await denied(await outsider.request.get(forged.href), 403);

    const { request } = await details(owner, { id });
    const revoked = await post(owner, "workflow/revoke", {
      id,
      revision: request.revision,
    });
    expect(revoked.ok()).toBeTruthy();
    for (const token of [final.token, trackingToken]) {
      await denied(
        await post(guest, "workflow/detail", { token }),
        401,
        403,
        404,
        410,
      );
    }
  });
});
