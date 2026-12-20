import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Role, FileInfo } from "@/lib/types";
import type { State, Context } from "./types";
import { fail, hash } from "@/server/core";
import { fileInfo as sign } from "@/server/files";
export const now = () => new Date().toISOString();
export function requireActive(s: State, id: string) {
  const b = s.businesses.find((b) => b.id === id);
  if (
    !b ||
    !(
      b.status === "active" ||
      (b.status === "trial" && b.trial_ends_at > now())
    )
  )
    fail("This studio is not active.", 403);
}
export function requireRole(s: State, ctx: Context, ...roles: Role[]) {
  const { businessId, user, role } = ctx;
  if (
    !user ||
    user.disabled ||
    !role ||
    !businessId ||
    !roles.includes(role) ||
    !s.members.some(
      (m) =>
        m.business_id === businessId &&
        m.user_id === user.id &&
        m.role === role,
    )
  )
    fail("Access denied.", 403);
  return { user, businessId, role };
}
export function audit(
  s: State,
  ctx: Context,
  action: string,
  details: object,
  businessId: string | null = ctx.businessId,
) {
  s.audit.push({
    id: randomUUID(),
    business_id: businessId,
    user_id: ctx.user?.id ?? null,
    action,
    details: { ...details, source: hash(ctx.ip).slice(0, 12) },
    created_at: now(),
  });
}
export function notify(
  s: State,
  m: {
    businessId: string;
    userId?: string | null;
    requestId?: string;
    title: string;
    body: string;
    href: string;
  },
) {
  if (m.userId)
    s.notifications.unshift({
      id: randomUUID(),
      business_id: m.businessId,
      user_id: m.userId,
      request_id: m.requestId ?? null,
      title: m.title,
      body: m.body,
      href: m.href,
      created_at: now(),
      read_at: null,
    });
}
export function fileInfo(file: FileInfo) {
  return sign(file);
}
export const pending = new WeakMap<State, { id: string; bytes: Buffer }[]>();
export async function saveFile(s: State, businessId: string, file: File) {
  const business = s.businesses.find((b) => b.id === businessId),
    plan = s.plans.find((p) => p.id === business?.plan_id);
  const queue = pending.get(s) || [];
  if (
    !file.size ||
    file.size > 1048576 * s.config.max_file_mb ||
    queue.reduce((n, f) => n + f.bytes.length, 0) + file.size > 3145728
  )
    fail("Choose files up to 3 MB combined and within the studio limit.", 413);
  if (
    !plan ||
    s.files
      .filter((f) => f.business_id === businessId)
      .reduce((n, f) => n + f.size, 0) +
      file.size >
      plan.storage_limit ||
    s.files.reduce((n, f) => n + f.size, 0) + file.size > 300 * 1048576
  )
    fail("Storage allowance reached.", 409);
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
      !["webp", "jpeg", "png"].includes(meta.format) ||
      file.type !== "image/" + meta.format
    )
      fail("Choose a valid JPEG, PNG, WebP or PDF file.");
  }
  const id = randomUUID();
  const row = {
    id,
    name: file.name.replace(/[\x00-\x1f\x7f/\\]/g, "_").slice(0, 180),
    mime: file.type,
    size: file.size,
    checksum: createHash("sha256").update(bytes).digest("hex"),
    url: "",
  };
  queue.push({ id, bytes });
  pending.set(s, queue);
  s.files.push({ ...row, business_id: businessId, created_at: now() });
  return row;
}
