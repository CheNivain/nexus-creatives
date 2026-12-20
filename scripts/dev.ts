import EmbeddedPostgres from "embedded-postgres";
import { existsSync } from "node:fs";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import postgres from "postgres";
import { migrate } from "./migrate";
import { passwordHash } from "../src/server/password";

async function run() {
  if (process.env.NODE_ENV === "production")
    throw Error("Local demo is unavailable in production.");
  const dir = resolve(".data");
  const files = resolve(dir, "files");
  await mkdir(files, { recursive: true, mode: 0o700 });
  const keyFile = resolve(dir, "local-key");
  if (!existsSync(keyFile))
    await writeFile(keyFile, randomBytes(32).toString("hex"), {
      mode: 0o600,
      flag: "wx",
    });
  const password = await readFile(keyFile, "utf8");
  const port = Number(process.env.NEXUS_DB_PORT || 54549);
  const pg = new EmbeddedPostgres({
    databaseDir: dir + "/pg",
    port,
    user: "postgres",
    password,
    authMethod: "scram-sha-256",
    postgresFlags: ["-h", "127.0.0.1", "-k", dir],
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: () => {},
  });
  if (!existsSync(dir + "/pg/PG_VERSION")) await pg.initialise();
  await pg.start();
  const url =
    "postgres://postgres:" + password + "@127.0.0.1:" + port + "/postgres";
  process.env.DATABASE_URL = url;
  process.env.NEXUS_LOCAL = "1";
  process.env.APP_SECRET = password;
  const db = postgres(url, { onnotice: () => {} });
  try {
    await migrate(db);
    if (
      !process.argv.includes("--database") &&
      !(await db`select 1 from profiles limit 1`).length
    ) {
      console.log("Preparing the demo studios…");
      const { seed } = await import("./seed");
      await seed(db, await passwordHash("NexusDemo!26"), files);
    }
    if (!process.argv.includes("--database")) {
      const { maintain } = await import("../src/server/maintenance");
      const args = process.argv.slice(2);
      const portIndex = args.findIndex(
        (arg) => arg === "--port" || arg === "-p",
      );
      const webPort =
        portIndex < 0 ? process.env.PORT || "3000" : args[portIndex + 1];
      const origin = process.env.CODEX_PREVIEW_HOST
        ? "https://" + process.env.CODEX_PREVIEW_HOST
        : "http://localhost:" + webPort;
      await maintain(db, origin);
    }
  } catch (e) {
    await pg.stop();
    throw e;
  } finally {
    await db.end();
  }
  if (process.argv.includes("--database")) {
    console.log("Database ready on", port);
    return;
  }
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "dev",
      "--webpack",
      ...process.argv.slice(2),
    ],
    { stdio: "inherit" },
  );
  for (const event of ["SIGINT", "SIGTERM"] as const)
    process.once(event, () => server.kill(event));
  server.on("exit", async (code) => {
    await pg.stop();
    process.exit(code ?? 0);
  });
}
run().catch((e) => {
  console.error(e);
  process.exit(1);
});
