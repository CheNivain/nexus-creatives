import { db, local, secret } from "../src/server/core";
import { maintain } from "../src/server/maintenance";
import { deliver } from "../src/server/mail";

async function run() {
  const { DATABASE_URL, APP_URL } = process.env;
  if (!DATABASE_URL || !APP_URL) throw Error("Set DATABASE_URL and APP_URL.");
  if (!local && new URL(APP_URL).protocol !== "https:") {
    throw Error("APP_URL must use HTTPS outside local development.");
  }
  secret();
  const count = await maintain(db, APP_URL);
  console.log("Deadline notifications queued", count);
  await deliver();
  const [row] = await db`select count(*)::int as waiting,
    count(*) filter(where attempts>=8)::int as exhausted from email_outbox`;
  console.log(
    "Mail still queued",
    row.waiting,
    "Retry limit reached",
    row.exhausted,
  );
  if (row.exhausted) process.exitCode = 1;
}

run()
  .catch((error) => {
    console.error(
      "Maintenance failed",
      error instanceof Error ? error.message : "unknown error",
    );
    process.exitCode = 1;
  })
  .finally(() => db.end());
