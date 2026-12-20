import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { freshDatabase } from "./cluster";
import type { TransactionSql } from "postgres";
import { APPROVAL_STATEMENT } from "../src/lib/workflow";

const specs = { quantity: 100, fulfilment: "collection" };
const checksum = "a".repeat(64);

async function fixture(sql: TransactionSql, plan: string) {
  const id = randomUUID(),
    customer = randomUUID(),
    user = randomUUID(),
    designer = randomUUID();
  const file = randomUUID(),
    request = randomUUID();
  const email = user + "@example.test";
  await sql`insert into businesses (id,name,slug,status,plan_id) values (${id},'Test studio',${id},'active',${plan})`;
  await sql`insert into profiles(id,name,email) values
    (${user},'Buyer',${email}),(${designer},'Designer',${designer + "@example.test"})`;
  await sql`insert into members (business_id,user_id,role) values (${id},${designer},'designer')`;
  await sql`insert into customers (id,business_id,user_id,name,email)
    values (${customer},${id},${user},'Buyer',${email})`;
  await sql`insert into files (id,business_id,name,mime,size,checksum)
    values (${file},${id},'One.jpg','image/jpeg',100,${checksum})`;
  await sql`insert into requests(id,business_id,customer_id,title,brief,category,specs,reference)
    values(${request},${id},${customer},'Order','Artwork','Labels',${sql.json(specs)},${request})`;
  return { id, customer, user, designer, file, request, email };
}

test("PostgreSQL transaction and tenant safeguards", async (t) => {
  const { db } = await freshDatabase(t);
  const rollback = new Error("Roll back temporary records");
  await assert.rejects(
    db.begin(async (sql) => {
      const plan = randomUUID();
      await sql`insert into plans(id,name,price,staff_limit,request_limit,storage_limit)
        values (${plan},'Test',1,1,2,200)`;
      const a = await fixture(sql, plan);
      const b = await fixture(sql, plan);
      // Savepoints let each deliberately illegal write fail without invalidating
      // the outer transaction. The outer transaction also rolls back new roles.
      async function denied(
        run: (tx: TransactionSql) => Promise<unknown>,
        message: RegExp,
      ) {
        await assert.rejects(sql.savepoint(run), message);
      }

      await t.test(
        "RLS hides records from a role with explicit table privileges",
        async () => {
          const role = "rls_" + randomUUID().replaceAll("-", "");
          await sql`create role ${sql(role)} nologin nosuperuser nobypassrls`;
          await sql`grant usage on schema public to ${sql(role)}`;
          await sql`grant select,insert,update on businesses,requests,profiles,files to ${sql(role)}`;
          await sql`set local role ${sql(role)}`;
          try {
            for (const table of [
              "businesses",
              "requests",
              "profiles",
              "files",
            ]) {
              assert.equal(
                (await sql`select id from ${sql(table)} limit 1`).length,
                0,
              );
            }
            assert.equal(
              (
                await sql`update requests set title='Other' where id=${a.request} returning id`
              ).length,
              0,
            );
            await denied(
              (tx) =>
                tx`insert into profiles(email,name) values ('unsafe@example.test','Unsafe')`,
              /row-level security/,
            );
          } finally {
            await sql`reset role`;
          }
        },
      );

      await t.test(
        "foreign keys keep orders, private files and financial documents in one tenant",
        async () => {
          await denied(
            (
              tx,
            ) => tx`insert into requests(business_id,customer_id,title,brief,category,specs,reference)
          values(${a.id},${b.customer},'Order','Brief','Cards',${tx.json(specs)},'foreign')`,
            /foreign key/,
          );
          await denied(
            (
              tx,
            ) => tx`insert into request_attachments (business_id,request_id,file_id)
          values(${a.id},${a.request},${b.file})`,
            /foreign key/,
          );
          await denied(
            (tx) =>
              tx`update businesses set logo_id=${b.file} where id=${a.id}`,
            /foreign key/,
          );
          await denied(
            (
              tx,
            ) => tx`insert into quotations (business_id,request_id,number,due_date)
          values(${a.id},${b.request},'Q1',current_date)`,
            /foreign key/,
          );
        },
      );

      await t.test(
        "staff, storage and current-month allowances apply at insertion",
        async () => {
          await denied(
            (tx) =>
              tx`insert into members(business_id,user_id,role) values (${a.id},${a.user},'production')`,
            /Staff allowance/,
          );
          await denied(
            (tx) => tx`insert into files(business_id,name,mime,size,checksum)
          values(${a.id},'Large','image/jpeg',101,${checksum})`,
            /Storage allowance/,
          );
          await sql`insert into requests(business_id,customer_id,title,brief,category,specs,reference)
          values (${a.id},${a.customer},'Last','Brief','Cards',${sql.json(specs)},'last')`;
          await denied(
            (
              tx,
            ) => tx`insert into requests(business_id,customer_id,title,brief,category,specs,reference)
          values(${a.id},${a.customer},'Extra','Brief','Cards',${tx.json(specs)},'extra')`,
            /Monthly request allowance/,
          );
        },
      );

      const proof1 = randomUUID(),
        proof2 = randomUUID(),
        file2 = randomUUID();
      const common = { business_id: a.id, request_id: a.request };
      await t.test(
        "only assigned staff can submit sequential, immutable proofs",
        async () => {
          await denied(
            (tx) =>
              tx`update requests set status='production' where id=${a.request}`,
            /Invalid workflow/,
          );
          await sql`update requests set status='review' where id=${a.request}`;
          await denied(
            (
              tx,
            ) => tx`update requests set designer_id=${b.designer},status='assigned'
          where id=${a.request}`,
            /Invalid designer/,
          );
          await sql`update requests set designer_id=${a.designer},status='assigned' where id=${a.request}`;
          await sql`update requests set status='designing' where id=${a.request}`;
          const first = {
            ...common,
            designer_id: a.designer,
            number: 1,
            id: proof1,
            file_id: a.file,
            specs: sql.json(specs),
          };
          await denied(
            (tx) =>
              tx`insert into artwork_versions ${tx({ ...first, number: 2 })}`,
            /Invalid artwork/,
          );
          await denied(
            (tx) =>
              tx`insert into artwork_versions ${tx({ ...first, designer_id: b.designer })}`,
            /Invalid artwork/,
          );
          await sql`insert into artwork_versions ${sql(first)}`;
          await denied(
            (tx) =>
              tx`update artwork_versions set message='Replaced' where id=${proof1}`,
            /Immutable/,
          );
          await denied(
            (tx) => tx`update files set checksum='tampered' where id=${a.file}`,
            /Immutable/,
          );
          await sql`update requests set status='changes' where id=${a.request}`;
          await sql`insert into files(id,business_id,name,mime,size,checksum)
          values(${file2},${a.id},'Two.jpg','image/jpeg',100,${"b".repeat(64)})`;
          await sql`insert into artwork_versions ${sql({ ...first, id: proof2, number: 2, file_id: file2 })}`;
        },
      );

      const approval = {
        ...common,
        version_id: proof2,
        file_id: file2,
        checksum: "b".repeat(64),
        actor_id: a.user,
        customer_email: a.email,
        customer_name: "Buyer",
        specs: sql.json(specs),
        statement: APPROVAL_STATEMENT,
      };
      await t.test(
        "approval checks current version, checksum, statement and customer identity",
        async () => {
          await denied(
            (tx) =>
              tx`insert into approvals ${tx({ ...approval, version_id: proof1, file_id: a.file, checksum })}`,
            /superseded/,
          );
          await denied(
            (tx) => tx`insert into approvals ${tx({ ...approval, checksum })}`,
            /superseded/,
          );
          await denied(
            (tx) =>
              tx`insert into approvals ${tx({ ...approval, actor_id: a.designer })}`,
            /Verified customer/,
          );
          await denied(
            (tx) =>
              tx`insert into approvals ${tx({ ...approval, statement: "OK" })}`,
            /check constraint/,
          );
          await denied(
            (tx) =>
              tx`update requests set status='approved' where id=${a.request}`,
            /customer approval/,
          );
          await sql`insert into approvals ${sql(approval)}`;
          await denied(
            (tx) => tx`insert into approvals ${tx(approval)}`,
            /superseded|unique/,
          );
          await denied(
            (tx) => tx`delete from approvals where request_id=${a.request}`,
            /Immutable/,
          );
        },
      );

      await t.test(
        "production uses the exact approved file and respects fulfilment",
        async () => {
          await denied(
            (
              tx,
            ) => tx`update requests set specs=${tx.json({ ...specs, quantity: 200 })}
          where id=${a.request}`,
            /new artwork and approval/,
          );
          await sql`update requests set status='production' where id=${a.request}`;
          const [job] =
            await sql`select a.file_id from production_jobs j join approvals a on a.id=j.approval_id
          where j.business_id=${a.id} and j.request_id=${a.request}`;
          assert.equal(job.file_id, file2);
          await denied(
            (tx) => tx`update production_jobs set status='completed'
          where request_id=${a.request}`,
            /controlled by/,
          );
          await denied(
            (tx) =>
              tx`update requests set status='delivery' where id=${a.request}`,
            /Invalid workflow/,
          );
          await sql`update requests set status='ready' where id=${a.request}`;
          await sql`update requests set status='completed' where id=${a.request}`;
          assert.equal(
            (
              await sql`select status from production_jobs where request_id=${a.request}`
            )[0].status,
            "completed",
          );
        },
      );
      throw rollback;
    }),
    (error) => error === rollback,
  );
});
