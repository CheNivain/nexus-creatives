import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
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
  if (!m || !b || selected === "personal")
    return { user, role: "customer", business: null };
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
      (n) =>
        n.user_id === user.id &&
        (business
          ? n.business_id === business.id
          : !memberships.some((m) => m.id === n.business_id) &&
            s.jobs.some(
              (j) =>
                j.request.id === n.request_id &&
                s.customers.some(
                  (c) =>
                    c.id === j.request.customer_id && c.user_id === user.id,
                ),
            )),
    )
    .slice(0, 100);
  return { session, nav: { memberships, notifications } };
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
      id !== "personal" &&
      !s.members.some((m) => m.business_id === id && m.user_id === p.id)
    )
      fail("No access.", 403);
    jar.set("nc-workspace", id, options);
    return { redirect: "/app" };
  }
  if (!["login", "register", "reset"].includes(action))
    fail("Unavailable.", 404);
  const email = z
    .email()
    .max(254)
    .parse(String(form.get("email")).trim().toLowerCase());
  const password = passwordField.parse(form.get("password"));
  let p = s.profiles.find((p) => p.email === email);
  let recovery: string | undefined;
  if (action === "register") {
    if (p) fail("An account with that email already exists.", 409);
    recovery = token();
    p = {
      id: randomUUID(),
      email,
      phone: "",
      name: z.string().trim().min(2).max(80).parse(form.get("name")),
      password: await passwordHash(password),
      recovery: hash(recovery),
      created_at: now(),
      platform_admin: false,
      disabled: false,
    };
    s.profiles.push(p);
  } else if (action === "reset") {
    if (!p || p.disabled || hash(String(form.get("recovery"))) !== p.recovery)
      fail("Incorrect account or recovery code.", 403);
    recovery = token();
    p.recovery = hash(recovery);
    p.password = await passwordHash(password);
    s.sessions = s.sessions.filter((r) => r.user_id !== p!.id);
  } else if (!p || p.disabled || !(await matches(password, p.password)))
    fail("Incorrect email or password.", 401);
  const key = token();
  s.sessions = s.sessions.filter((r) => r.hash !== raw);
  s.sessions.push({
    hash: hash(key),
    user_id: p.id,
    expires: new Date(Date.now() + 43200000).toISOString(),
  });
  jar.set("nc-session", key, options);
  jar.delete("nc-workspace");
  audit(s, { ...ctx, user: safeUser(p) }, "auth." + action, {}, null);
  return {
    redirect:
      action === "register" && form.get("customer") !== "true"
        ? "/onboarding"
        : "/app",
    recovery,
  };
}
