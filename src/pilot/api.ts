import { setSession } from "./identity";
import { guestSession, issueGuestSession } from "./guest";
import { cookies } from "next/headers";
import { fail, hash } from "@/server/core";
import type { State, Context } from "./types";
import { auth, sessionFor } from "./auth";
import { loadState, throttle } from "./store";
import { fileInfo, now, requireActive } from "./helpers";
import { workflow } from "./workflow";
import { isApproved } from "./workflow-rules";
import { manage } from "./manage";
import { finance, financialSummary } from "./finance";

function workspace(s: State, ctx: Context, action: string, f: FormData) {
  const { user, businessId, role } = ctx;
  if (
    !user ||
    !role ||
    role === "platform" ||
    !businessId ||
    role === "customer"
  )
    fail("Sign in first.", 403);
  if (action === "read") {
    for (const n of s.notifications)
      if (
        n.user_id === user.id &&
        (!businessId || n.business_id === businessId) &&
        !n.read_at &&
        (f.get("id") === "all" || f.get("id") === n.id)
      )
        n.read_at = now();
    return { ok: true };
  }
  if (action !== "list") fail("Unknown action.", 404);
  if (businessId) requireActive(s, businessId);
  const requests = s.jobs
    .flatMap(({ request: r, versions, approvals }) => {
      const b = s.businesses.find((b) => b.id === r.business_id);
      if (
        !b ||
        !(
          b.status === "active" ||
          (b.status === "trial" && b.trial_ends_at > now())
        )
      )
        return [];
      const customer = s.customers.find(
        (c) => c.business_id === r.business_id && c.id === r.customer_id,
      );
      if (!customer) return [];
      if (
        r.business_id !== businessId ||
        (role === "designer" && r.designer_id !== user.id) ||
        (role === "production" && !isApproved(r, versions[0], approvals[0]))
      )
        return [];
      const {
        id,
        title,
        reference,
        due_date,
        status,
        priority,
        category,
        created_at,
        updated_at,
      } = r;
      return [
        {
          id,
          title,
          reference,
          due_date,
          status,
          priority,
          category,
          created_at,
          updated_at,
          customer: customer.name,
          designer:
            s.profiles.find((p) => p.id === r.designer_id)?.name ?? null,
          studio: b.name,
          slug: b.slug,
          number: versions[0]?.number ?? null,
          file: versions[0] ? fileInfo(versions[0].file) : null,
        },
      ];
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  return {
    requests,
    financial:
      role === "owner" && businessId
        ? financialSummary(s, businessId)
        : undefined,
  };
}

export async function pilotApi(
  area: string,
  action: string,
  origin: string,
  ip: string,
  form: FormData,
) {
  if (
    [
      "login",
      "redeem",
      "register",
      "reset",
      "submit",
      "approve",
      "create",
      "comment",
    ].includes(action)
  ) {
    await throttle(ip + "/" + area + "/" + action);
    if (action === "approve" && form.get("token"))
      await throttle("approve/" + hash(String(form.get("token"))), 8);
  }
  const { state: s, commit } = await loadState();
  if (area === "public" && action === "business") {
    const b = s.businesses.find((b) => b.slug === form.get("slug"));
    if (!b) fail("Studio unavailable.", 404);
    requireActive(s, b.id);
    const {
      id,
      name,
      slug,
      color,
      phone,
      address,
      description,
      email,
      whatsapp,
      hours,
      services,
      website,
    } = b;
    const logo = s.files.find(
      (f) => f.id === b.logo_id && f.business_id === id,
    );
    return {
      id,
      name,
      slug,
      color,
      phone,
      address,
      description,
      email,
      whatsapp,
      hours,
      services,
      website,
      logo_url: logo ? fileInfo(logo).url : null,
    };
  }
  const session = await sessionFor(s);
  if (area === "manage" && (action === "create" || action === "accept")) {
    const sid = hash((await cookies()).get("nc-session")?.value || "");
    if (
      !session ||
      !s.sessions.some(
        (r) => r.hash === sid && r.verified && r.user_id === session.user.id,
      )
    )
      fail("Verify your email or use your sign-in provider to continue.", 403);
  }
  const ctx: Context = {
    origin,
    ip,
    user: session?.user ?? null,
    role: session?.role ?? null,
    businessId: session?.business?.id ?? null,
  };
  if (area === "workflow" || area === "finance")
    ctx.guestSession = await guestSession(form);
  const fn = ({ auth, manage, workflow, workspace, finance } as const)[
    area as "auth"
  ];
  if (!["auth", "manage", "workflow", "workspace", "finance"].includes(area))
    fail("Unavailable.", 404);
  const result: unknown = await fn(s, ctx, action, form);
  await commit();
  if (
    area === "auth" &&
    result &&
    typeof result === "object" &&
    "sessionKey" in result
  ) {
    const { sessionKey, ...safe } = result;
    await setSession(String(sessionKey), origin.startsWith("https:"));
    return safe;
  }
  if (area === "workflow" && action === "redeem")
    return issueGuestSession(result, origin);
  if (
    area === "manage" &&
    result &&
    typeof result === "object" &&
    "switchTo" in result
  )
    (await cookies()).set("nc-workspace", String(result.switchTo), {
      secure: origin.startsWith("https:"),
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 43200,
    });
  return result;
}
