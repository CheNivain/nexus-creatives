import { r2 } from "./r2";
import {
  createHmac,
  randomUUID,
  createHash,
  timingSafeEqual,
} from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { z } from "zod";
import { db, fail, local, secret, type DB } from "./core";
import { supabase } from "./supabase";
import type { FileInfo } from "@/lib/types";
type FileRow = Omit<FileInfo, "url">;
const sum = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const path = (id: string) => join(process.cwd(), ".data/files", id);
const sign = (id: string, until: string) =>
  createHmac("sha256", secret())
    .update("file/" + id + "/" + until)
    .digest("hex");
export function fileInfo(row: FileRow): FileInfo {
  const { id, name, mime, size, checksum } = row;
  const expires = String(Date.now() + 900000);
  return {
    id,
    name,
    mime,
    size,
    checksum,
    url:
      "/api/file/" + id + "?expires=" + expires + "&sig=" + sign(id, expires),
  };
}
export async function getFile(sql: DB, businessId: string, id: string) {
  const [row] = await sql<
    FileRow[]
  >`select * from files where business_id=${businessId} and id=${id}`;
  if (!row) fail("File unavailable.", 404);
  return fileInfo(row);
}
export async function saveFile(sql: DB, businessId: string, file: File) {
  const [settings] = await sql`select max_file_mb from platform_settings`;
  if (
    !(file instanceof File) ||
    !file.size ||
    file.size > settings.max_file_mb * 1048576
  )
    fail("Select a valid file up to " + settings.max_file_mb + " MB.");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (file.type === "application/pdf") {
    if (
      bytes.subarray(0, 5).toString() !== "%PDF-" ||
      !bytes.subarray(-2048).includes("%%EOF")
    )
      fail("Invalid PDF.");
  } else {
    const meta = await sharp(bytes, { limitInputPixels: 50000000 })
      .metadata()
      .catch(() => null);
    if (
      !meta ||
      !["jpeg", "png", "webp"].includes(meta.format) ||
      file.type !== "image/" + meta.format
    )
      fail("Upload a JPEG, PNG, WebP or PDF file.");
  }
  const row = {
    id: randomUUID(),
    business_id: businessId,
    name: file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 200),
    mime: file.type,
    size: file.size,
    checksum: sum(bytes),
  };
  await sql`insert into files ${sql(row)}`;
  if (local) await writeFile(path(row.id), bytes, { flag: "wx", mode: 0o600 });
  else if (process.env.STORAGE_PROVIDER === "r2")
    await r2(businessId, row.id, { bytes, mime: row.mime });
  else {
    const { error } = await supabase(true)
      .storage.from("artwork")
      .upload(businessId + "/" + row.id, bytes, {
        upsert: false,
        contentType: row.mime,
      });
    if (error) fail("Private storage is unavailable.", 503);
  }
  return fileInfo(row);
}
export async function serveFile(req: Request, id: string) {
  const q = new URL(req.url).searchParams;
  const expires = q.get("expires") || "",
    sig = q.get("sig") || "";
  if (
    !z.uuid().safeParse(id).success ||
    !/^\d{13}$/.test(expires) ||
    Number(expires) < Date.now() ||
    !/^[\da-f]{64}$/.test(sig) ||
    !timingSafeEqual(Buffer.from(sig), Buffer.from(sign(id, expires)))
  )
    fail("File link expired or invalid.", 403);
  const hosted =
    process.env.NEXT_PUBLIC_PILOT === "1"
      ? await import("@/pilot/store")
      : null;
  const [row] = hosted
    ? (await hosted.loadState()).state.files.filter((f) => f.id === id)
    : await db`select * from files where id=${id}`;
  if (!row) fail("File unavailable.", 404);
  let bytes: Buffer;
  if (hosted) bytes = await hosted.loadBytes(id);
  else if (local) bytes = await readFile(path(id));
  else if (process.env.STORAGE_PROVIDER === "r2")
    bytes = Buffer.from(await (await r2(row.business_id, id)).arrayBuffer());
  else {
    const { data } = await supabase(true)
      .storage.from("artwork")
      .download(row.business_id + "/" + id);
    if (!data) fail("File unavailable.", 404);
    bytes = Buffer.from(await data.arrayBuffer());
  }
  if (row.checksum !== sum(bytes))
    fail("Integrity check failed. Contact the studio.", 409);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Content-Disposition":
        (q.has("download") ? "attachment" : "inline") +
        "; filename*=UTF-8''" +
        encodeURIComponent(row.name),
    },
  });
}
