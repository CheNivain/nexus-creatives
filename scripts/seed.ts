import type { Sql } from "postgres";
import { randomUUID } from "node:crypto";
import { portalSlug } from "../src/lib/manage";
import { projects, studios } from "./seed-catalog";
import { seedOrder, type SeedCustomer, type Person } from "./seed-orders";
import { seedFile } from "./seed-storage";

/** Invoked by the isolated development launcher on an empty database. */
export async function seed(db: Sql, passwordHash: string, storageDir: string) {
  if (
    process.env.NODE_ENV === "production" ||
    process.env.NEXUS_LOCAL !== "1"
  ) {
    throw new Error("Demo fixtures require the local development launcher.");
  }
  const now = Date.now();
  const day = 86_400_000;
  await db.begin(async (sql) => {
    if ((await sql`select 1 from profiles limit 1`).length) return;
    async function account(
      name: string,
      email: string,
      phone: string,
      created: Date,
      admin = false,
    ) {
      const id = randomUUID();
      await sql`insert into profiles ${sql({ id, name, email, phone, created_at: created, platform_admin: admin })}`;
      await sql`insert into local_credentials values (${id},${passwordHash})`;
      return { id, name, email };
    }
    const admin = await account(
      "Nexus Admin",
      "admin@nexus.test",
      "",
      new Date(now - 280 * day),
      true,
    );
    for (const [position, studio] of studios.entries()) {
      const businessId = randomUUID();
      const created = new Date(now - [214, 124, 8][position] * day);
      const address = (alias: string) => alias + "@" + studio.key + ".test";
      const phone = (offset: number) =>
        "+94 00 " + (400 + position) + " " + (1000 + offset);
      const services = [...new Set(projects.map((p) => p.category))];
      await sql`insert into businesses (id,name,slug,description,address,hours,phone,whatsapp,email,color,services,plan_id,status,created_at,trial_ends_at)
        values (${businessId},${studio.name},${portalSlug(studio.name)},${studio.description},${studio.address},${studio.hours},
        ${phone(0)},${phone(1)},${address("hello")},${studio.color},${services},${studio.plan},${studio.status},${created},${new Date(created.getTime() + 14 * day)})`;
      const logo = await seedFile(
        sql,
        storageDir,
        businessId,
        studio.key + ".png",
        "logo.png",
        created,
      );
      await sql`update businesses set logo_id=${logo.id} where id=${businessId}`;

      async function member(
        name: string,
        role: string,
        offset: number,
        alias = role,
      ) {
        const user = await account(
          name,
          address(alias),
          phone(offset),
          created,
        );
        await sql`insert into members ${sql({ business_id: businessId, user_id: user.id, role, created_at: created })}`;
        return user;
      }
      const owner = await member(studio.owner, "owner", 2);
      const production = await member(studio.production, "production", 3);
      const designers: Person[] = [];
      for (const [i, name] of studio.designers.entries())
        designers.push(
          await member(
            name,
            "designer",
            4 + i,
            i ? "designer" + (i + 1) : "designer",
          ),
        );
      const customers: SeedCustomer[] = [];
      for (const [i, project] of projects.entries()) {
        const contact = await account(
          project.name,
          address(i ? project.art : "customer"),
          phone(i + 20),
          created,
        );
        const customerId = randomUUID();
        await sql`insert into customers ${sql({
          id: customerId,
          business_id: businessId,
          user_id: contact.id,
          name: contact.name,
          email: contact.email,
          phone: phone(i + 20),
          company: project.company,
          created_at: created,
        })}`;
        customers.push({ ...contact, customerId, project });
      }
      const data = { businessId, owner, production, designers, customers };
      for (let i = studio.jobs - 1; i >= 0; i--)
        await seedOrder(sql, storageDir, data, i, now);
      await sql`insert into audit_logs(business_id,user_id,action,details,created_at)
        values (${businessId},${owner.id},'Business registered',${sql.json({ name: studio.name })},${created}),
          (${businessId},${admin.id},${studio.status === "trial" ? "Trial started" : "Subscription activated"},
          ${sql.json({ plan: studio.plan })},${new Date(created.getTime() + day)})`;
    }
  });
}
