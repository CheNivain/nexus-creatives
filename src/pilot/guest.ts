import { cookies } from "next/headers";
import { z } from "zod";
import { fail, hash, token } from "@/server/core";
import { now, requireActive } from "./helpers";
import type { Context, State } from "./types";

const session = z.object({
  id: z.uuid(),
  secret: z.string().length(43),
  expires: z.iso.datetime(),
});

// The URL after redemption contains only an order ID. The proof of access
// stays in a separate HttpOnly cookie per order so two jobs can coexist.
export async function guestSession(form: FormData) {
  const id = z.uuid().safeParse(form.get("token"));
  if (!id.success) return;
  return (await cookies()).get("nc-order-" + id.data)?.value;
}

// Called only after the conditional snapshot commit succeeds. Two concurrent
// redemptions cannot both set a valid cookie.
export async function issueGuestSession(result: unknown, origin: string) {
  const { id, secret, expires } = session.parse(result);
  (await cookies()).set("nc-order-" + id, secret, {
    httpOnly: true,
    sameSite: "strict",
    secure: origin.startsWith("https:"),
    path: "/api",
    expires: new Date(expires),
  });
  return { id };
}

export function requireGuest(s: State, ctx: Context, bid: string) {
  if (
    ctx.user?.disabled ||
    ctx.user?.platform_admin ||
    (ctx.role && ctx.role !== "customer") ||
    s.members.some((m) => m.business_id === bid && m.user_id === ctx.user?.id)
  )
    fail(
      "Use a separate browser signed out of the shop to open a guest order.",
      403,
    );
}

export function redeem(s: State, ctx: Context, form: FormData) {
  const raw = form.get("token");
  const digest =
    typeof raw === "string" && /^[\w-]{43}$/.test(raw) ? hash(raw) : "";
  const job = s.jobs.find((j) => j.guestHash === digest);
  if (!job || job.guestSessionHash || job.expires <= now())
    fail(
      "This link was used, expired or revoked. If you already opened the order, use your bookmarked page in the same browser. If you lost access, contact your print shop with the order reference.",
      404,
    );
  requireGuest(s, ctx, job.request.business_id);
  requireActive(s, job.request.business_id);
  const secret = token();
  job.guestHash = null;
  delete job.guestPin;
  job.guestSessionHash = hash(secret);
  return { id: job.request.id, secret, expires: job.expires };
}
