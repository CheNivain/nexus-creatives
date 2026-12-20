import assert from "node:assert/strict";
import test from "node:test";
import { freshDatabase } from "./cluster";

test("Deadline reminders are scoped, idempotent and respect email preferences", async (t) => {
  const { db, readMessage } = await freshDatabase(t);
  const { maintain } = await import("../src/server/maintenance");
  const origin = "http://localhost:3000";
  const [studio, other] = await db`insert into businesses(name,slug)
    values ('Forest','forest'),('Lake','lake') returning id`;
  const [owner, designer, staff, outsider] =
    await db`insert into profiles(name,email)
    values ('Owner','owner@example.test'),('Designer','designer@example.test'),
      ('Staff','staff@example.test'),('Other','other@example.test') returning id`;
  await db`insert into members(business_id,user_id,role) values
    (${studio.id},${owner.id},'owner'),(${studio.id},${designer.id},'designer'),
    (${studio.id},${staff.id},'production'),(${other.id},${outsider.id},'owner')`;
  const [customer] = await db`insert into customers(business_id,name,email)
    values(${studio.id},'Customer','client@example.test') returning id`;
  const [request] =
    await db`insert into requests(business_id,customer_id,title,category,brief,specs,due_date)
    values(${studio.id},${customer.id},'Open day','Flyers','Duplex','{"fulfilment":"collection"}',
    (now() at time zone 'Asia/Colombo')::date+1) returning id`;
  await db`update requests set status='review' where id=${request.id}`;
  await db`update requests set status='assigned',designer_id=${designer.id} where id=${request.id}`;
  await db`insert into sessions values ('expired',${owner.id},now()-interval '1 hour'),
    ('active',${owner.id},now()+interval '1 hour')`;
  await db`insert into guest_access_tokens (business_id,request_id,token_hash,expires_at)
    values (${studio.id},${request.id},'old',now()-interval '31 days'),
      (${studio.id},${request.id},'recent',now()-interval '1 day')`;
  const queue = () => maintain(db, origin);
  assert.deepEqual((await Promise.all([queue(), queue()])).sort(), [0, 2]);
  const notices = await db`select user_id,href from notifications`;
  assert.deepEqual(
    notices.map((n) => n.user_id).sort(),
    [owner.id, designer.id].sort(),
  );
  assert.ok(notices.every((n) => n.href === "/app/requests/" + request.id));
  const emails = await db`select payload from email_outbox`;
  assert.equal(emails.length, 2);
  assert.ok(
    emails.every(
      (e) =>
        readMessage(e.payload).href === origin + "/app/requests/" + request.id,
    ),
  );
  assert.deepEqual(
    (await db`select token_hash from sessions`).map((r) => r.token_hash),
    ["active"],
  );
  assert.deepEqual(
    (await db`select token_hash from guest_access_tokens`).map(
      (r) => r.token_hash,
    ),
    ["recent"],
  );
  await db`update businesses set settings='{"email_enabled":false}',status='suspended' where id=${studio.id}`;
  await db`update requests set due_date=due_date-1 where id=${request.id}`;
  assert.equal(await queue(), 0);
  await db`update businesses set status='active' where id=${studio.id}`;
  assert.equal(await queue(), 2);
  assert.equal((await db`select id from notifications`).length, 4);
  assert.equal((await db`select id from email_outbox`).length, 2);
});
