import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { fail, secret, hash } from "@/server/core";
import { emptyFinance } from "./finance";
import type { State } from "./types";
import { pending } from "./helpers";

export const pilot = process.env.NEXT_PUBLIC_PILOT === "1";
export function initialState(): State {
  return {
    profiles: [],
    businesses: [],
    members: [],
    invitations: [],
    customers: [],
    jobs: [],
    files: [],
    sessions: [],
    notifications: [],
    audit: [],
    finance: emptyFinance(),
    config: { auto_approve: true, max_file_mb: 3, trial_days: 30 },
    plans: [
      {
        id: "starter",
        name: "Starter",
        price: 1990,
        staff_limit: 2,
        request_limit: 50,
        storage_limit: 2 * 2 ** 30,
      },
      {
        id: "professional",
        name: "Professional",
        price: 4990,
        staff_limit: 10,
        request_limit: 300,
        storage_limit: 20 * 2 ** 30,
      },
      {
        id: "business",
        name: "Business",
        price: 9990,
        staff_limit: 25,
        request_limit: 1000,
        storage_limit: 50 * 2 ** 30,
      },
    ],
  };
}
async function call<T>(body: object): Promise<T> {
  const endpoint = process.env.PILOT_URL,
    key = process.env.PILOT_SERVICE_KEY;
  if (!endpoint || !key) fail("Pilot storage is not configured.", 503);
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
    },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(18000),
  });
  if (response.status === 409)
    fail("The workspace changed. Refresh and try again.", 409);
  if (response.status === 413)
    fail("Pilot capacity reached. Contact support.", 413);
  if (!response.ok) fail("Private storage unavailable.", 503);
  return response.json();
}
function key(scope: string) {
  return Buffer.from(hash("pilot-v1/" + scope + "/" + secret()), "hex");
}
function seal(bytes: Buffer, scope: string) {
  const nonce = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(scope), nonce);
  return Buffer.concat([
    nonce,
    c.update(bytes),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64");
}
function open(encoded: string, scope: string) {
  const b = Buffer.from(encoded, "base64");
  const d = createDecipheriv("aes-256-gcm", key(scope), b.subarray(0, 12));
  d.setAuthTag(b.subarray(-16));
  return Buffer.concat([d.update(b.subarray(12, -16)), d.final()]);
}
export async function loadState() {
  const { revision, payload } = await call<{
    revision: number;
    payload: string;
  }>({ op: "read" });
  const state: State = payload
    ? JSON.parse(gunzipSync(open(payload, "state")).toString())
    : initialState();
  const previous = JSON.stringify(state);
  async function commit() {
    const next = JSON.stringify(state);
    if (next === previous) return;
    const files = (pending.get(state) || []).map(({ id, bytes }) => ({
      id,
      data: seal(bytes, id),
    }));
    await call({
      op: "commit",
      payload: seal(gzipSync(next), "state"),
      revision,
      files,
    });
  }
  return { state, commit };
}
export async function loadBytes(id: string) {
  const row = await call<{ data: string }>({ op: "file", id });
  return open(row.data, id);
}
export async function throttle(key: string, maximum = 15) {
  const row = await call<{ hits: number }>({
    op: "limit",
    id: hash(key + secret()),
  });
  if (row.hits > maximum)
    fail("Too many attempts. Try again in 10 minutes.", 429);
}
