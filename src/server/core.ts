import postgres, { type ISql } from "postgres";
import {
  randomBytes,
  createHash,
  createCipheriv,
  createDecipheriv,
} from "node:crypto";
import type { Role, User } from "@/lib/types";

export type DB = ISql;
export interface Context {
  user: User | null;
  role: Role | null;
  businessId: string | null;
  origin: string;
  ip: string;
}
export const local =
  process.env.NODE_ENV !== "production" && process.env.NEXUS_LOCAL === "1";
const globalDB = globalThis as typeof globalThis & { nexus?: postgres.Sql };
export const db = (globalDB.nexus ??= postgres(
  process.env.DATABASE_URL || "postgres://127.0.0.1:1/unconfigured",
  {
    prepare: false,
    max: 10,
    idle_timeout: 20,
    connect_timeout: 6,
    types: {
      dateOnly: {
        to: 1082,
        from: [1082],
        serialize: (v: string) => v,
        parse: (v: string) => v,
      },
    },
  },
) as postgres.Sql);
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
export function fail(message: string, status = 400): never {
  throw new RequestError(message, status);
}
export function requireRole(ctx: Context, ...roles: Role[]) {
  const { user, role, businessId } = ctx;
  if (!user || user.disabled || !role || !roles.includes(role) || !businessId)
    fail("Access denied.", 403);
  return { user, role, businessId };
}
export async function requireActive(businessId: string) {
  const [active] =
    await db`select 1 from businesses where id=${businessId} and (status='active' or (status='trial' and trial_ends_at>now()))`;
  if (!active)
    fail("This workspace is inactive. Contact the administrator.", 403);
}
export const hash = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export function secret() {
  const key = process.env.APP_SECRET;
  if (!key || key.length < 32)
    throw Error("Configure APP_SECRET with at least 32 random characters.");
  return key;
}
export async function audit(
  sql: DB,
  ctx: Context,
  action: string,
  details: object,
  businessId: string | null = ctx.businessId,
) {
  await sql`insert into audit_logs(business_id,user_id,action,details) values(${businessId},${ctx.user?.id ?? null},${action},${JSON.stringify({ ...details, source: hash(ctx.ip + secret()).slice(0, 16) })}::jsonb)`;
}
export interface Mail {
  email: string;
  title: string;
  body: string;
  href: string;
}
function mailKey() {
  return Buffer.from(hash("mail/" + secret()), "hex");
}
export async function enqueue(sql: DB, message: Mail) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", mailKey(), iv);
  const encrypted = Buffer.concat([
    iv,
    cipher.update(JSON.stringify(message), "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  await sql`insert into email_outbox(payload) values(${encrypted.toString("base64")})`;
}
export function readMessage(encoded: string): Mail {
  const data = Buffer.from(encoded, "base64");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    mailKey(),
    data.subarray(0, 12),
  );
  cipher.setAuthTag(data.subarray(-16));
  return JSON.parse(
    Buffer.concat([
      cipher.update(data.subarray(12, -16)),
      cipher.final(),
    ]).toString(),
  );
}
export async function notify(
  sql: DB,
  m: Omit<Mail, "email"> & {
    businessId: string;
    email?: string;
    userId?: string | null;
    requestId?: string;
  },
) {
  if (m.userId) {
    const url = new URL(m.href, "https://nexus.invalid");
    await sql`insert into notifications(business_id,user_id,request_id,title,body,href) values(${m.businessId},${m.userId},${m.requestId ?? null},${m.title},${m.body},${url.pathname + url.search})`;
    const [optOut] =
      await sql`select 1 from businesses where id=${m.businessId} and settings->>'email_enabled'='false'`;
    if (optOut) return;
  }
  if (m.email)
    await enqueue(sql, {
      email: m.email,
      title: m.title,
      body: m.body,
      href: m.href,
    });
}
export async function limit(key: string, max: number) {
  const [row] =
    await db`insert into public_limits as l values(${hash(key)},1,now()+interval '10 minutes')
 on conflict(key) do update set hits=case when l.expires_at<now() then 1 else l.hits+1 end,
 expires_at=case when l.expires_at<now() then excluded.expires_at else l.expires_at end returning hits`;
  if (row.hits > max) fail("Too many requests. Try again in ten minutes.", 429);
}
