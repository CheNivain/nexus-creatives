import { randomUUID } from "node:crypto";
import { contactInput, portalInput } from "@/lib/manage";
import type { Business } from "@/lib/types";
import { fail } from "@/server/core";
import type { State, Context } from "./types";
import { audit, requireActive, requireRole, now, saveFile } from "./helpers";
import { accept, changeTeam, team } from "./manage-team";
import { platform, trialEnd, usage } from "./manage-platform";

async function portal(
  s: State,
  ctx: Context,
  form: FormData,
  existing?: Business,
) {
  const user = ctx.user;
  if (!user || user.platform_admin || user.disabled)
    fail("Sign in with a business account.", 403);
  let services: unknown;
  try {
    services = JSON.parse(String(form.get("services")));
  } catch {
    fail("Choose one or more services.");
  }
  const details = portalInput.parse({
    address: "",
    description: "",
    phone: "",
    whatsapp: "",
    hours: "",
    website: "",
    ...Object.fromEntries(form),
    services,
  });
  if (
    s.businesses.some((b) => b.slug === details.slug && b.id !== existing?.id)
  )
    fail("That portal URL is already taken.", 409);
  const logo = form.get("logo");
  if (
    logo &&
    (!(logo instanceof File) ||
      !["image/jpeg", "image/png", "image/webp"].includes(logo.type))
  )
    fail("Upload a JPEG, PNG or WebP logo.");
  const created = now();
  const b: Business = existing ?? {
    ...details,
    id: randomUUID(),
    created_at: created,
    updated_at: created,
    logo_id: null,
    logo_url: null,
    settings: { email_enabled: false },
    plan_id: "professional",
    status: s.config.auto_approve ? "trial" : "pending",
    trial_ends_at: trialEnd(s),
  };
  if (!existing) {
    s.businesses.push(b);
    s.members.push({
      business_id: b.id,
      user_id: user.id,
      role: "owner",
      created_at: created,
    });
  } else Object.assign(existing, details, { updated_at: created });
  if (logo instanceof File) b.logo_id = (await saveFile(s, b.id, logo)).id;
  else if (form.get("remove_logo") === "true") b.logo_id = null;
  audit(
    s,
    ctx,
    existing ? "business.updated" : "business.created",
    { slug: b.slug },
    b.id,
  );
  return existing ? { ok: true } : { switchTo: b.id };
}

function saveContact(s: State, ctx: Context, bid: string, form: FormData) {
  const { id, email, ...fields } = contactInput.parse(Object.fromEntries(form));
  if (id) {
    const record = s.customers.find(
      (c) => c.business_id === bid && c.id === id && c.email === email,
    );
    if (!record) fail("Customer not found or email changed.", 409);
    Object.assign(record, fields);
  } else {
    if (s.customers.some((c) => c.business_id === bid && c.email === email))
      fail("There is already a contact with this email.", 409);
    // The shop may record a contact, but it cannot grant an account access to orders.
    s.customers.push({
      ...fields,
      business_id: bid,
      email,
      user_id: null,
      id: randomUUID(),
      created_at: now(),
    });
  }
  audit(
    s,
    ctx,
    id ? "customer.updated" : "customer.created",
    id ? { id } : {},
    bid,
  );
  return { ok: true };
}

function customers(s: State, bid: string) {
  const orders = new Map<string, { orders: number; last_order: string }>();
  for (const { request: r } of s.jobs) {
    if (r.business_id !== bid) continue;
    const prior = orders.get(r.customer_id);
    orders.set(r.customer_id, {
      orders: (prior?.orders ?? 0) + 1,
      last_order:
        prior && prior.last_order > r.created_at
          ? prior.last_order
          : r.created_at,
    });
  }
  return s.customers
    .filter((c) => c.business_id === bid)
    .map(({ id, name, company, email, phone }) => ({
      id,
      name,
      company,
      email,
      phone,
      ...(orders.get(id) ?? { orders: 0, last_order: null }),
    }))
    .sort(
      (a, b) =>
        (b.last_order ?? "").localeCompare(a.last_order ?? "") ||
        a.name.localeCompare(b.name),
    );
}

export async function manage(
  s: State,
  ctx: Context,
  action: string,
  form: FormData,
): Promise<unknown> {
  if (
    ["platform", "configure", "plan", "account", "subscription"].includes(
      action,
    )
  )
    return platform(s, ctx, action, form);
  if (action === "accept") return accept(s, ctx, form);
  if (action === "create") return portal(s, ctx, form);
  const { businessId } = requireRole(s, ctx, "owner");
  const b = s.businesses.find((b) => b.id === businessId);
  if (!b) fail("Workspace unavailable.", 404);
  if (action === "usage") return { business: usage(s, b), plans: s.plans };
  requireActive(s, businessId);
  switch (action) {
    case "update":
      return portal(s, ctx, form, b);
    case "team":
      return team(s, businessId);
    case "invite":
    case "revoke":
    case "member":
      return changeTeam(s, ctx, businessId, action, form);
    case "customers":
      return customers(s, businessId);
    case "customer":
      return saveContact(s, ctx, businessId, form);
    default:
      fail("Unknown management action.", 404);
  }
}
