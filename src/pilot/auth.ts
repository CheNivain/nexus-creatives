import { cookies } from "next/headers";
import { enrol, makeSession } from "./identity";
import { z } from "zod";
import { fail, hash, token } from "@/server/core";
import { matches, passwordHash } from "@/server/password";
import type { Session, User } from "@/lib/types";
import type { State, Profile, Context } from "./types";
import { audit, now, fileInfo } from "./helpers";
import { loadState } from "./store";

export function safeUser(p: Profile): User {
  const { id, name, email, phone, platform_admin, disabled } = p;
  return { id, name, email, phone, platform_admin, disabled };
}
export async function sessionFor(s: State): Promise<Session | null> {
  const jar = await cookies();
  const raw = jar.get("nc-session")?.value;
  if (!raw) return null;
  const sid = hash(raw);
  const record = s.sessions.find((r) => r.hash === sid && r.expires > now());
  const p =
    record && s.profiles.find((p) => p.id === record.user_id && !p.disabled);
  if (!p) return null;
  const user = safeUser(p);
  if (user.platform_admin) return { user, role: "platform", business: null };
  const selected = jar.get("nc-workspace")?.value;
  const membership = s.members.filter((m) => m.user_id === user.id);
  const m = membership.find((m) => m.business_id === selected) ?? membership[0];
  const b = m && s.businesses.find((b) => b.id === m.business_id);
  if (!m || !b) return { user, role: "customer", business: null };
  const logo = s.files.find(
    (f) => f.id === b.logo_id && f.business_id === b.id,
  );
  return {
    user,
    role: m.role,
    business: { ...b, logo_url: logo ? fileInfo(logo).url : null },
  };
}
export async function pilotPage() {
  if (!(await cookies()).has("nc-session")) return null;
  const { state: s } = await loadState();
  const session = await sessionFor(s);
  if (!session) return null;
  const { business, user } = session;
  const memberships = s.members
    .filter((m) => m.user_id === user.id)
    .map((m) => s.businesses.find((b) => b.id === m.business_id)!)
    .map(({ id, name }) => ({ id, name }));
  const notifications = s.notifications
    .filter(
      (n) => n.user_id === user.id && business && n.business_id === business.id,
    )
    .slice(0, 100);
  const sid = hash((await cookies()).get("nc-session")!.value);
  const verified = s.sessions.some((r) => r.hash === sid && r.verified);
  return { session, verified, nav: { memberships, notifications } };
}
const passwordField = z.string().min(10).max(128);
export async function auth(
  s: State,
  ctx: Context,
  action: string,
  form: FormData,
) {
  const jar = await cookies();
  const options = {
    httpOnly: true,
    path: "/",
    maxAge: 43200,
    secure: ctx.origin.startsWith("https:"),
    sameSite: "lax" as const,
  };
  const raw = hash(jar.get("nc-session")?.value || "");
  s.sessions = s.sessions.filter((r) => r.expires > now());
  if (action === "logout") {
    s.sessions = s.sessions.filter((r) => r.hash !== raw);
    jar.delete("nc-session");
    jar.delete("nc-workspace");
    return { redirect: "/" };
  }
  if (action === "switch" || action === "profile") {
    const p = s.profiles.find((p) => p.id === ctx.user?.id);
    if (!p) fail("Sign in first.", 403);
    if (action === "profile") {
      p.name = z.string().trim().min(2).max(80).parse(form.get("name"));
      p.phone = z.string().max(30).parse(form.get("phone"));
      return { ok: true };
    }
    const id = String(form.get("id"));
    if (
      id === "personal" ||
      !s.members.some((m) => m.business_id === id && m.user_id === p.id)
    )
      fail("No access.", 403);
    jar.set("nc-workspace", id, options);
    return { redirect: "/app" };
  }
  if (!["login", "register", "reset"].includes(action))
    fail("Unavailable.", 404);
  let p: Profile | undefined;
  let recovery: string | undefined;
  let redirect = "/app";
  if (action === "register") {
    ({ p, recovery, redirect } = await enrol(s, form));
  } else {
    const email = z
      .email()
      .max(254)
      .parse(String(form.get("email")).trim().toLowerCase());
    const password = passwordField.parse(form.get("password"));
    p = s.profiles.find((x) => x.email === email);
    if (!p || p.disabled || !p.password)
      fail("Use the original sign-in method for this account.", 403);
    if (action === "reset") {
      if (
        !p.recovery ||
        hash(String(form.get("recovery")).trim()) !== p.recovery
      )
        fail("Incorrect account or recovery code.", 403);
      recovery = token();
      p.recovery = hash(recovery);
      p.password = await passwordHash(password);
      s.sessions = s.sessions.filter((r) => r.user_id !== p!.id);
    } else if (!(await matches(password, p.password)))
      fail("Use the original sign-in method for this account.", 403);
  }
  const key = makeSession(
    s,
    p,
    jar.get("nc-session")?.value ?? "",
    action === "register",
  );
  audit(s, { ...ctx, user: safeUser(p) }, "auth." + action, {}, null);
  // The dispatcher sets the browser session only after an atomic state commit.
  return { redirect, recovery, sessionKey: key };
}
