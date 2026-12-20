import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { freshDatabase } from "./cluster";
import type { Context } from "../src/server/core";
import type { User } from "../src/lib/types";
import type { PlatformData } from "../src/lib/manage";

function payload(fields: Record<string, string> = {}) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return form;
}

test("Administration, membership and customer separation", async (t) => {
  const { db, readMessage, limit } = await freshDatabase(t);
  const { manage } = await import("../src/server/manage");
  const { workflow } = await import("../src/server/workflow");
  const { workspace } = await import("../src/server/workspace");
  const guest: Context = {
    user: null,
    role: null,
    businessId: null,
    origin: "http://localhost:3000",
    ip: "127.0.0.1",
  };
  async function actor(name: string, admin = false) {
    const [user] = await db<
      User[]
    >`insert into profiles(name,email,platform_admin) values(${name},${name + "@example.test"},${admin}) returning *`;
    return {
      ...guest,
      role: admin ? "platform" : "customer",
      user,
    } as Context & { user: User };
  }
  const platform = await actor("admin", true),
    owner = await actor("founder"),
    designer = await actor("artist"),
    other = await actor("other");
  const studio = (await manage(
    owner,
    "create",
    payload({
      name: "Leaf Studio",
      slug: "leaf-studio",
      color: "#5122aa",
      email: owner.user.email,
      services: '["Banners"]',
    }),
  )) as { switchTo: string };
  const id = studio.switchTo;
  owner.businessId = id;
  owner.role = "owner";
  const customerOrder = {
    name: "Maya",
    email: "maya@example.test",
    mobile: "+94775551212",
    title: "Sporting event banners",
    brief: "Please use red",
    business_id: id,
    category: "Banners",
    specs: JSON.stringify({
      kind: "design",
      quantity: 50,
      unit: "mm",
      fulfilment: "collection",
    }),
  };
  const submission = (await workflow(
    guest,
    "submit",
    payload(customerOrder),
  )) as { id: string };
  const requestId = submission.id;
  const [{ payload: mail }] =
    await db`select payload from email_outbox order by created_at desc limit 1`;
  const token = readMessage(mail).href.split("/track/")[1];
  await t.test(
    "platform supervision discloses no private orders or proofs",
    async () => {
      const result = (await manage(
        platform,
        "platform",
        payload(),
      )) as PlatformData;
      assert.equal(result.businesses[0].requests, 1);
      const dashboard = JSON.stringify(result);
      for (const hidden of [
        customerOrder.brief,
        customerOrder.title,
        customerOrder.email,
        token,
        requestId,
      ])
        assert(!dashboard.includes(hidden));
      await assert.rejects(
        workspace(platform, "list", payload()),
        /Unavailable/,
      );
      await assert.rejects(
        workflow(platform, "detail", payload({ id: requestId })),
        /unavailable/,
      );
      await assert.rejects(
        workflow(platform, "detail", payload({ token })),
        /unavailable/,
      );
      await assert.rejects(
        manage(owner, "platform", payload()),
        /Platform access required/,
      );
      await assert.rejects(
        manage(
          platform,
          "account",
          payload({ id: platform.user.id, disabled: "true" }),
        ),
        /cannot be changed/,
      );
    },
  );
  await t.test(
    "suspension blocks new work and guest access, reactivation restores it",
    async () => {
      const change = (status: string) =>
        manage(
          platform,
          "subscription",
          payload({ status, id, plan_id: "starter" }),
        );
      await change("suspended");
      await assert.rejects(
        workflow(guest, "submit", payload(customerOrder)),
        /inactive/,
      );
      await assert.rejects(
        workflow(guest, "detail", payload({ token })),
        /unavailable/,
      );
      await assert.rejects(workspace(owner, "list", payload()), /inactive/);
      await change("active");
      await workflow(guest, "detail", payload({ token }));
      const [logs] =
        await db`select count(*)::int as n from audit_logs where action='platform.subscription' and user_id=${platform.user.id} and business_id=${id}`;
      assert.equal(logs.n, 2);
    },
  );
  await t.test(
    "invitations reserve seats, bind to one account and support revocation",
    async () => {
      const invite = (email: string) =>
        manage(owner, "invite", payload({ role: "designer", email }));
      const secret = async () => {
        const [row] =
          await db`select payload from email_outbox order by created_at desc limit 1`;
        return new URL(readMessage(row.payload).href).searchParams.get(
          "token",
        )!;
      };
      await invite(designer.user.email);
      const revoked = await secret();
      await assert.rejects(invite(other.user.email), /No staff seats/);
      const [invitation] =
        await db`select * from invitations where business_id=${id}`;
      assert.notEqual(invitation.token_hash, revoked);
      await manage(owner, "revoke", payload({ id: invitation.id }));
      await assert.rejects(
        manage(designer, "accept", payload({ token: revoked })),
        /expired/,
      );
      await invite(designer.user.email);
      const valid = await secret();
      await assert.rejects(
        manage(other, "accept", payload({ token: valid })),
        /expired/,
      );
      const race = await Promise.allSettled([
        manage(designer, "accept", payload({ token: valid })),
        manage(designer, "accept", payload({ token: valid })),
      ]);
      assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
      await assert.rejects(
        manage(owner, "member", payload({ id: owner.user.id, role: "remove" })),
        /own access/,
      );
      designer.role = "designer";
      designer.businessId = id;
      await assert.rejects(
        manage(designer, "team", payload()),
        /Access denied/,
      );
      await assert.rejects(
        workflow(designer, "detail", payload({ id: requestId })),
        /unavailable/,
      );
    },
  );
  await t.test(
    "public request limits count concurrent submissions",
    async () => {
      const key = randomUUID();
      const attempts = await Promise.allSettled([
        limit(key, 2),
        limit(key, 2),
        limit(key, 2),
      ]);
      assert.equal(attempts.filter((a) => a.status === "fulfilled").length, 2);
      const rejected = attempts.find((a) => a.status === "rejected");
      assert.equal(rejected?.reason.status, 429);
    },
  );
});
