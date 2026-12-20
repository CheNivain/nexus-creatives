import type { TestContext } from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:net";
import EmbeddedPostgres from "embedded-postgres";
import { migrate } from "../scripts/migrate";
async function freePort(): Promise<number> {
  return new Promise((accept, reject) => {
    const listener = createServer();
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", () => {
      const address = listener.address();
      if (typeof address === "object" && address)
        listener.close(() => accept(address.port));
    });
  });
}

// Tests have their own disposable, loopback-only cluster, independent of any
// developer or hosted project configured in the parent environment.
export async function freshDatabase(t: TestContext) {
  const port = await freePort();
  const password = randomBytes(32).toString("hex");
  const folder = resolve(".data");
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const server = new EmbeddedPostgres({
    port,
    user: "postgres",
    password,
    authMethod: "scram-sha-256",
    databaseDir: resolve(folder, "test-" + randomUUID()),
    postgresFlags: ["-h", "127.0.0.1", "-k", folder],
    persistent: false,
    autoRehydrateSymlinks: true,
    onLog: () => {},
  });
  await server.initialise();
  await server.start();
  process.env.DATABASE_URL = `postgres://postgres:${password}@127.0.0.1:${port}/postgres`;
  process.env.APP_SECRET = password;
  process.env.NEXUS_LOCAL = "1";
  const core = await import("../src/server/core").catch(async (error) => {
    await server.stop();
    throw error;
  });
  t.after(async () => {
    try {
      await core.db.end();
    } finally {
      await server.stop();
    }
  });
  await migrate(core.db);
  return core;
}
