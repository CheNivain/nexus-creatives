import { z } from "zod";
import type { TransactionSql } from "postgres";
import { contactInput, portalInput } from "@/lib/manage";
import {
  audit,
  db,
  fail,
  requireActive,
  requireRole,
  type Context,
} from "./core";
import { saveFile } from "./files";
import { accept, changeTeam, team } from "./manage-team";
import { plans, platform, usage } from "./manage-platform";

function parsePortal(form: FormData) {
  const input = Object.fromEntries(form);
  let services;
  try {
    services = JSON.parse(String(input.services));
  } catch {
    fail("Choose one or more services.");
  }
  return portalInput.parse({
    address: "",
    phone: "",
    whatsapp: "",
    description: "",
    website: "",
    hours: "",
    ...input,
    services,
  });
}

async function savePortal(
  sql: TransactionSql,
  ctx: Context,
  form: FormData,
  id?: string,
) {
  const user = ctx.user;
  if (!user || user.platform_admin || user.disabled)
    fail("Sign in with a business account.", 403);
  const { services, ...details } = parsePortal(form);
  const logo = form.get("logo");
  if (
    logo &&
    (!(logo instanceof File) ||
      !["image/jpeg", "image/png", "image/webp"].includes(logo.type))
  ) {
    fail("Upload a JPEG, PNG or WebP logo.");
  }
  let businessId = id;
  if (!id) {
    const [row] = await sql`insert into businesses
      (name,slug,email,plan_id,status,trial_ends_at)
      select ${details.name}, ${details.slug}, ${details.email}, 'professional',
        case when auto_approve then 'trial' else 'pending' end,
        now()+make_interval(days=>trial_days)
      from platform_settings where id=1
      on conflict (slug) do nothing returning id`;
    if (!row) fail("That portal URL is already taken.", 409);
    businessId = row.id as string;
    await sql`insert into members(business_id,user_id,role) values(${businessId},${user.id},'owner')`;
  }
  if (!businessId) fail("Workspace not found.", 404);
  const email =
    z.enum(["true", "false"]).parse(form.get("email_enabled") ?? "true") ===
    "true";
  try {
    await sql`update businesses set ${sql(details)}, services=${services}::text[],
      settings=jsonb_set(settings, '{email_enabled}', to_jsonb(${email}::boolean)),
      updated_at=now() where id=${businessId}`;
  } catch (err) {
    if (err instanceof Error && "code" in err && err.code === "23505")
      fail("That portal URL is already taken.", 409);
    throw err;
  }
  if (logo instanceof File) {
    const file = await saveFile(sql, businessId, logo);
    await sql`update businesses set logo_id=${file.id} where id=${businessId}`;
  } else if (form.get("remove_logo") === "true") {
    await sql`update businesses set logo_id=null where id=${businessId}`;
  }
  await audit(
    sql,
    ctx,
    id ? "business.updated" : "business.created",
    { slug: details.slug },
    businessId,
  );
  return id ? { ok: true } : { switchTo: businessId };
}

async function contact(
  sql: TransactionSql,
  ctx: Context,
  businessId: string,
  form: FormData,
) {
  const { id, email, ...fields } = contactInput.parse(Object.fromEntries(form));
  if (id) {
    // Historical orders belong to the original verified email address.
    const [updated] = await sql`update customers set ${sql(fields)}
      where id=${id} and business_id=${businessId} and email=${email} returning id`;
    if (!updated) fail("Customer not found or email changed.", 409);
  } else {
    const [added] =
      await sql`insert into customers ${sql({ ...fields, email, business_id: businessId })}
      on conflict (business_id,email) do nothing returning id`;
    if (!added) fail("There is already a customer with this email.", 409);
  }
  await audit(
    sql,
    ctx,
    id ? "customer.updated" : "customer.created",
    id ? { id } : {},
    businessId,
  );
  return { ok: true };
}

export async function manage(
  ctx: Context,
  action: string,
  form: FormData,
): Promise<unknown> {
  if (
    ["platform", "plan", "account", "configure", "subscription"].includes(
      action,
    )
  ) {
    return platform(ctx, action, form);
  }
  if (action === "accept") return accept(ctx, form);
  if (action === "create") return db.begin((sql) => savePortal(sql, ctx, form));

  const { user, businessId } = requireRole(ctx, "owner");
  if (action === "team") return team(businessId);
  if (action === "usage") {
    const [[business], available] = await Promise.all([
      usage(businessId),
      plans(),
    ]);
    return { business, plans: available };
  }
  if (action === "customers") {
    return db`select c.id, c.name, c.email, c.phone, c.company, count(r.id)::int as orders,
      max(r.created_at) as last_order from customers c
      left join requests r on r.business_id=c.business_id and r.customer_id=c.id
      where c.business_id=${businessId} group by c.id order by max(r.created_at) desc nulls last, c.name`;
  }

  await requireActive(businessId);
  return db.begin(async (sql) => {
    await sql`select id from businesses where id=${businessId} for update`;
    const [owner] = await sql`select 1 from members where user_id=${user.id}
      and business_id=${businessId} and role='owner'`;
    if (!owner) fail("Administrator access required.", 403);
    switch (action) {
      case "update":
        return savePortal(sql, ctx, form, businessId);
      case "customer":
        return contact(sql, ctx, businessId, form);
      case "invite":
      case "revoke":
      case "member":
        return changeTeam(sql, ctx, businessId, action, form);
      default:
        fail("Unknown action.", 404);
    }
  });
}
