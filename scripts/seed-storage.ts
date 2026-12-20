import { randomUUID, createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { TransactionSql } from "postgres";

/** Give each sample its own private object, even if the print is a re-order. */
export async function seedFile(
  sql: TransactionSql,
  storageDir: string,
  businessId: string,
  filename: string,
  name: string,
  when: Date,
) {
  const id = randomUUID();
  const bytes = await readFile(path.join(process.cwd(), "fixtures", filename));
  const checksum = createHash("sha256").update(bytes).digest("hex");
  const mime = filename.endsWith(".png") ? "image/png" : "image/jpeg";
  await writeFile(path.join(storageDir, id), bytes, {
    mode: 0o600,
    flag: "wx",
  });
  await sql`insert into files ${sql({ id, business_id: businessId, name, mime, size: bytes.byteLength, checksum, created_at: when })}`;
  return { id, checksum };
}
