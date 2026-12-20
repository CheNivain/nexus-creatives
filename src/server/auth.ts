import { cookies } from "next/headers";
import { z } from "zod";
import { db, local, enqueue, fail, token, hash, type Context } from "./core";
import type { User, Session, Business, Role } from "@/lib/types";
import { supabase } from "./supabase";
import { matches, passwordHash } from "./password";
import { fileInfo } from "./files";
const emailField = z.email().max(254);
const passwordField = z
  .string()
  .min(10, "Use at least 10 characters.")
  .max(128);
const nameField = z.string().trim().min(2).max(80);
const options = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: !local,
  path: "/",
  maxAge: 43200,
};
export async function switchTo(id: string) {
  (await cookies()).set("nc-workspace", id, options);
}
export async function current(): Promise<Session | null> {
  const cookie = await cookies();
  const raw = cookie.get("nc-session")?.value;
  if (!raw) return null;
  const selected = cookie.get("nc-workspace")?.value || "";
  const [row] = await db<
    {
      user: User;
      business: Business | null;
      role: Role | null;
      logo: Parameters<typeof fileInfo>[0] | null;
    }[]
  >`
    select to_jsonb(p) as "user", to_jsonb(b) as business,m.role,to_jsonb(f) as logo
    from sessions s join profiles p on p.id=s.user_id
    left join lateral (
      select mm.role,mm.business_id from members mm
      where mm.user_id=p.id and ${selected} <> 'personal' and not p.platform_admin
      order by (mm.business_id::text=${selected}) desc,mm.created_at limit 1
    ) m on true
    left join businesses b on m.business_id=b.id
    left join files f on f.id=b.logo_id and f.business_id=b.id
    where s.token_hash=${hash(raw)} and not p.disabled and s.expires_at>now()`;
  if (!row) return null;
  const { user, business, logo } = row;
  if (business) business.logo_url = logo ? fileInfo(logo).url : null;
  return {
    user,
    business,
    role: user.platform_admin ? "platform" : (row.role ?? "customer"),
  };
}
async function login(userId: string) {
  const secret = token();
  const [profile] =
    await db`select * from profiles where id=${userId} and not disabled`;
  if (!profile) fail("This account is inactive.", 403);
  await db`update customers set user_id=${userId} where user_id is null and email=${profile.email}`;
  await db`insert into sessions values(${hash(secret)},${userId},now()+interval '12 hours')`;
  const jar = await cookies();
  jar.set("nc-session", secret, options);
  jar.delete("nc-workspace");
  return { redirect: "/app" };
}
export async function authenticate(ctx: Context, action: string, f: FormData) {
  const jar = await cookies();
  if (action === "logout") {
    await db`delete from sessions where token_hash=${hash(jar.get("nc-session")?.value || "")}`;
    jar.delete("nc-session");
    jar.delete("nc-workspace");
    return { redirect: "/" };
  }
  if (action === "profile" && ctx.user) {
    const name = nameField.parse(f.get("name")),
      phone = z.string().max(30).parse(f.get("phone"));
    await db`update profiles set name=${name},phone=${phone} where id=${ctx.user.id}`;
    return { ok: true };
  }
  if (action === "switch" && ctx.user) {
    const id = String(f.get("id"));
    if (
      id !== "personal" &&
      !(
        await db`select 1 from members where user_id=${ctx.user.id} and business_id=${z.uuid().parse(id)}`
      ).length
    )
      fail("No membership.", 403);
    await switchTo(id);
    return { redirect: "/app" };
  }
  if (action === "reset") {
    const secret = z.string().min(30).max(300).parse(f.get("token"));
    const password = passwordField.parse(f.get("password"));
    let id: string;
    if (local) {
      id = await db.begin(async (sql) => {
        const [match] =
          await sql`delete from local_resets where token_hash=${hash(secret)} and expires_at>now() returning user_id`;
        if (!match) fail("This link has expired. Request a new link.");
        await sql`update local_credentials set password_hash=${await passwordHash(password)} where user_id=${match.user_id}`;
        await sql`delete from local_resets where user_id=${match.user_id}`;
        return String(match.user_id);
      });
    } else {
      const client = supabase();
      const { data } = await client.auth.verifyOtp({
        token_hash: secret,
        type: "recovery",
      });
      if (!data.user) fail("This link has expired. Request a new link.");
      if ((await client.auth.updateUser({ password })).error)
        fail("Could not change password.");
      id = data.user.id;
    }
    await db`delete from sessions where user_id=${id}`;
    return { redirect: "/login" };
  }
  const email = emailField.parse(String(f.get("email")).trim().toLowerCase());
  if (action === "forgot") {
    if (local) {
      const [user] =
        await db`select id from profiles where email=${email} and not disabled`;
      if (user) {
        const secret = token();
        await db`insert into local_resets values(${hash(secret)},${user.id},now()+interval '30 minutes')`;
        await enqueue(db, {
          email,
          title: "Reset your password",
          body: "This one-time link expires in 30 minutes.",
          href: ctx.origin + "/reset?token=" + secret,
        });
      }
    } else
      await supabase().auth.resetPasswordForEmail(email, {
        redirectTo: ctx.origin + "/reset",
      });
    return { message: "Check your inbox for a password reset link." };
  }
  if (local && action === "demo") {
    const [user] =
      await db`select id from profiles where email=${email} and email in ('owner@colombo.test','designer@colombo.test','production@colombo.test','customer@colombo.test','admin@nexus.test','owner@malabe.test','owner@ceylon.test')`;
    if (!user) fail("Unknown demo account.");
    return login(user.id);
  }
  if (action !== "login" && action !== "register") fail("Unavailable.", 404);
  const password = passwordField.parse(f.get("password"));
  const name = action === "register" ? nameField.parse(f.get("name")) : "";
  let id: string;
  if (local) {
    if (action === "register") {
      id = await db.begin(async (sql) => {
        const [user] =
          await sql`insert into profiles(name,email) values(${name},${email}) on conflict(email) do nothing returning id`;
        if (!user)
          fail(
            "An account with that email already exists. Sign in to continue.",
            409,
          );
        await sql`insert into local_credentials values(${user.id},${await passwordHash(password)})`;
        return String(user.id);
      });
    } else {
      const [user] =
        await db`select p.id,c.password_hash from profiles p join local_credentials c on c.user_id=p.id where email=${email}`;
      if (!user || !(await matches(password, user.password_hash)))
        fail("Incorrect email or password.", 401);
      id = user.id;
    }
  } else {
    const client = supabase();
    const { data, error } =
      action === "register"
        ? await client.auth.signUp({
            email,
            password,
            options: { data: { name }, emailRedirectTo: ctx.origin + "/login" },
          })
        : await client.auth.signInWithPassword({ email, password });
    if (error || !data.user)
      fail("Check your credentials and email confirmation.", 401);
    if (!data.session || !data.user.email_confirmed_at)
      return { message: "Confirm your email, then sign in to continue." };
    id = data.user.id;
    await db`insert into profiles(id,name,email) values(${id},${String(data.user.user_metadata.name || email).slice(0, 80)},${email}) on conflict(id) do nothing`;
    if (
      !(await db`select 1 from profiles where id=${id} and email=${email}`)
        .length
    )
      fail(
        "Contact support to reconcile your changed email before signing in.",
        403,
      );
  }
  await login(id);
  return {
    redirect:
      action === "register" && f.get("customer") !== "true"
        ? "/onboarding"
        : "/app",
  };
}
