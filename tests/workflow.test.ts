import { strict as assert } from "node:assert";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { freshDatabase } from "./cluster";
import { APPROVAL_STATEMENT, type RequestDetail } from "../src/lib/workflow";
import type { Context } from "../src/server/core";
import type { User } from "../src/lib/types";

function form(data: object) {
  const body = new FormData();
  for (const [k, v] of Object.entries(data))
    body.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  return body;
}

// Always create a disposable, loopback-only cluster. Never connect to a
// developer's local workspace or hosted project from this test.
test("Workflow integrity in a fresh PostgreSQL cluster", async (t) => {
  const { db, readMessage, hash } = await freshDatabase(t);
  const { workflow } = await import("../src/server/workflow");
  async function profile(name: string) {
    const [user] = await db<
      User[]
    >`insert into profiles(name,email) values (${name},${name + "@example.test"}) returning *`;
    return user;
  }
  const owner = await profile("owner"),
    designer = await profile("designer"),
    production = await profile("operator");
  const customer = await profile("customer"),
    outsider = await profile("outsider");
  const [studio, other] = await db`insert into businesses(name,slug,services)
    values ('Studio','studio','{Labels}'),('Other','other','{Cards}') returning id`;
  const bid: string = studio.id;
  await db`insert into members (business_id,user_id,role) values
    (${bid},${owner.id},'owner'),(${bid},${designer.id},'designer'),(${bid},${production.id},'production'),
    (${other.id},${outsider.id},'owner')`;
  const browser: Context = {
    user: null,
    role: null,
    businessId: null,
    origin: "http://localhost:3000",
    ip: "127.0.0.1",
  };
  function userAs(
    user: User,
    role: Context["role"],
    businessId: string | null = bid,
  ): Context {
    return { ...browser, user, role, businessId };
  }
  const admin = userAs(owner, "owner");
  const client = userAs(customer, "customer", null);
  const operator = userAs(production, "production");
  const specs = {
    kind: "design",
    unit: "mm",
    quantity: 25,
    fulfilment: "delivery",
    address: "12 Main Road",
  };
  const { id, token, reference } = (await workflow(
    browser,
    "submit",
    form({
      business_id: bid,
      name: customer.name,
      email: customer.email,
      mobile: "+94 77 555 0123",
      title: "Bottles",
      category: "Labels",
      brief: "Blue and gold",
      specs,
    }),
  )) as { id: string; token: string; reference: string };
  const [{ payload }] =
    await db`select payload from email_outbox order by created_at desc limit 1`;
  const message = readMessage(payload);
  const secret = message.href.split("/track/")[1];
  const detail = (ctx: Context, scope: object = { id }) =>
    workflow(ctx, "detail", form(scope)) as Promise<RequestDetail>;
  const update = async (
    ctx: Context,
    action: string,
    data: object,
    scope: object = { id },
  ) =>
    workflow(
      ctx,
      action,
      form({
        ...scope,
        ...data,
        revision: (await detail(ctx, scope)).request.revision,
      }),
    );
  const stage = (ctx: Context, status: string) =>
    update(ctx, "transition", { status });

  await t.test(
    "Read-only tracking, verified links, customer and staff scopes",
    async () => {
      assert.match(reference, /^NC-\d{4}-0001$/);
      assert.equal(message.email, customer.email);
      assert.notEqual(secret, token);
      assert.equal((await detail(browser, { token })).customer, null);
      assert.equal((await detail(browser, { token: secret })).role, "guest");
      assert.equal((await detail(client)).role, "customer");
      const links = await db`select token_hash from guest_access_tokens`;
      assert.deepEqual(
        links.map((l) => l.token_hash).sort(),
        [hash(secret), hash(token)].sort(),
      );
      for (const ctx of [
        browser,
        userAs(outsider, "owner", other.id),
        operator,
        userAs(designer, "designer"),
        userAs(owner, "customer", null),
      ]) {
        await assert.rejects(detail(ctx), /unavailable/);
      }
      await assert.rejects(detail(admin, { token: secret }), /unavailable/);
      await assert.rejects(
        detail(browser, { id: randomUUID(), token: secret }),
        /unavailable/,
      );
      await assert.rejects(
        update(browser, "comment", { message: "Hello" }, { token }),
        /permission/,
      );
      await assert.rejects(stage(admin, "production"), /unavailable/);
      await assert.rejects(
        db`update requests set status='approved' where id=${id}`,
        /Invalid workflow/,
      );
    },
  );

  await t.test(
    "Composite foreign keys and RLS protect every tenant",
    async () => {
      const [file] =
        await db`insert into files (business_id,name,mime,size,checksum)
      values (${other.id},'other.pdf','application/pdf',10,'x') returning id`;
      await assert.rejects(
        db`insert into request_attachments values (${bid},${id},${file.id})`,
        /foreign key/,
      );
      await db`create role workflow_reader nologin`;
      await db`grant select on all tables in schema public to workflow_reader`;
      await db.begin(async (tx) => {
        await tx`set local role workflow_reader`;
        assert.equal((await tx`select * from requests`).length, 0);
        assert.equal((await tx`select * from guest_access_tokens`).length, 0);
        assert.equal((await tx`select * from files`).length, 0);
      });
    },
  );

  async function proof(number: number) {
    const [file] =
      await db`insert into files(business_id,name,mime,size,checksum)
      values (${bid},'label.pdf','application/pdf',10,${hash("proof-" + number)}) returning id,checksum`;
    const [version] =
      await db`insert into artwork_versions(business_id,request_id,designer_id,file_id,number,specs)
      select business_id,id,designer_id,${file.id},${number},specs from requests where id=${id} returning id`;
    return {
      file_id: file.id,
      checksum: file.checksum,
      version_id: version.id,
    };
  }
  await update(admin, "assign", { designer_id: designer.id });
  await stage(userAs(designer, "designer"), "designing");
  const v1 = await proof(1);
  await update(
    browser,
    "revise",
    { version_id: v1.version_id, message: "Lighten the blue" },
    { token: secret },
  );
  const v2 = await proof(2);
  await t.test(
    "Database rejects outdated, forged, mismatched and duplicate approvals",
    async () => {
      const approve = (overrides: object) =>
        db`insert into approvals ${db({
          business_id: bid,
          request_id: id,
          customer_email: customer.email,
          customer_name: customer.name,
          actor_id: customer.id,
          statement: APPROVAL_STATEMENT,
          specs: db.json(specs),
          ...v2,
          ...overrides,
        })}`;
      for (const invalid of [
        v1,
        { actor_id: owner.id },
        { checksum: "tampered" },
        { file_id: v1.file_id },
        { statement: "OK" },
        { specs: db.json({ ...specs, quantity: 1 }) },
      ]) {
        await assert.rejects(
          approve(invalid),
          /invalid|Verified customer|check constraint/,
        );
      }
      await assert.rejects(
        db`update requests set status='production' where id=${id}`,
        /Invalid workflow/,
      );
      const payload = form({
        id,
        version_id: v2.version_id,
        statement: APPROVAL_STATEMENT,
        revision: (await detail(client)).request.revision,
      });
      const race = await Promise.allSettled([
        workflow(client, "approve", payload),
        workflow(client, "approve", payload),
      ]);
      assert.equal(race.filter((r) => r.status === "fulfilled").length, 1);
      await assert.rejects(approve({}), /invalid/);
      await assert.rejects(
        db`delete from approvals where request_id=${id}`,
        /Immutable/,
      );
      await assert.rejects(
        db`update artwork_versions set file_id=${v1.file_id} where id=${v2.version_id}`,
        /Immutable/,
      );
      await assert.rejects(
        db`update files set checksum='replacement' where id=${v2.file_id}`,
        /Immutable/,
      );
      await assert.rejects(
        db`update requests set specs='{"fulfilment":"collection"}' where id=${id}`,
        /Specification change/,
      );
      const { approvals } = await detail(client);
      const pdf = (await workflow(
        client,
        "approval-pdf",
        form({ id, approval_id: approvals[0].id }),
      )) as Response;
      assert.equal(
        Buffer.from(await pdf.arrayBuffer())
          .subarray(0, 5)
          .toString(),
        "%PDF-",
      );
    },
  );

  await t.test(
    "New specifications invalidate consent, and production receives only the reapproved file",
    async () => {
      await update(admin, "specs", { specs: { ...specs, quantity: 40 } });
      await assert.rejects(detail(operator), /unavailable/);
      await assert.rejects(stage(admin, "production"), /unavailable/);
      const v3 = await proof(3);
      await update(
        browser,
        "approve",
        { version_id: v3.version_id, statement: APPROVAL_STATEMENT },
        { token: secret },
      );
      const record = await detail(operator);
      assert.equal(record.versions.length, 1);
      assert.equal(record.versions[0].file.checksum, v3.checksum);
      assert.equal(record.approvals[0].specs.quantity, 40);
      const approvalId = record.approvals[0].id;
      await assert.rejects(
        db`insert into production_jobs(business_id,request_id,approval_id,status)
      values(${bid},${id},${approvalId},'completed')`,
        /controlled/,
      );
      await stage(operator, "production");
      await assert.rejects(
        db`update requests set status='ready' where id=${id}`,
        /Invalid workflow/,
      );
      await stage(operator, "delivery");
      await stage(operator, "completed");
      const [job] =
        await db`select status,approval_id from production_jobs where request_id=${id}`;
      assert.equal(job.status, "completed");
      assert.equal(job.approval_id, approvalId);
      await db`update guest_access_tokens set expires_at=now()-interval '1 hour' where token_hash=${hash(token)}`;
      await assert.rejects(detail(browser, { token }), /unavailable/);
      await update(admin, "revoke", {});
      await assert.rejects(detail(browser, { token: secret }), /unavailable/);
    },
  );
});
