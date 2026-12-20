import { readFile, readdir } from "node:fs/promises";
import postgres from "postgres";
import { resolve } from "node:path";
export async function migrate(sql: postgres.Sql) {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(81438225)`;
    await tx`create table if not exists nexus_migrations(name text primary key,applied_at timestamptz default now())`;
    await tx`alter table nexus_migrations enable row level security`;
    for (const name of (await readdir("supabase/migrations"))
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      if ((await tx`select 1 from nexus_migrations where name=${name}`).length)
        continue;
      console.log("Applying", name);
      await tx.unsafe(await readFile("supabase/migrations/" + name, "utf8"));
      await tx`insert into nexus_migrations(name) values(${name})`;
    }
  });
}
if (process.argv[1] === resolve("scripts/migrate.ts")) {
  if (!process.env.DATABASE_URL)
    throw new Error("Set DATABASE_URL to the target database first.");
  const sql = postgres(process.env.DATABASE_URL, { prepare: false });
  migrate(sql).finally(() => sql.end());
}
