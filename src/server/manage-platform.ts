import { z } from "zod";
import { audit, db, fail, type Context } from "./core";
import { configInput, planInput, subscriptionStates } from "@/lib/manage";

/** Storage, requests and memberships are computed from committed rows.
 * Central reporting has no access path to proofs, tokens or customer briefs.
 */
export async function usage(businessId: string | null) {
  return db`
    select b.id, b.name, b.slug, b.created_at, b.status, b.trial_ends_at, b.plan_id,
      (select count(*)::integer from members m where m.business_id=b.id) as seats,
      (select count(*)::integer from requests r where r.business_id=b.id
        and r.created_at >= date_trunc('month',now(),'Asia/Colombo')) as requests,
      f.bytes, f.uploads_30d, f.volume_30d, f.average_file,
      (select count(*)::int from requests r where r.business_id=b.id and r.created_at>=now()-interval '30 days') as orders_30d
    from businesses b cross join lateral (
      select coalesce(sum(size),0)::float8 bytes,
      count(*) filter(where created_at>=now()-interval '30 days')::int uploads_30d,
      coalesce(sum(size) filter(where created_at>=now()-interval '30 days'),0)::float8 volume_30d,
      coalesce(avg(size) filter(where created_at>=now()-interval '30 days'),0)::float8 average_file
      from files where business_id=b.id
    ) f
    where ${businessId === null ? db`true` : db`b.id=${businessId}`}
    order by b.created_at desc`;
}

export async function plans() {
  return db`select id, name, price, staff_limit, request_limit, storage_limit::float8 as storage_limit
    from plans order by price`;
}

export async function platform(ctx: Context, action: string, form: FormData) {
  if (!ctx.user?.platform_admin || ctx.user.disabled)
    fail("Platform access required.", 403);
  if (action === "platform") {
    const [businesses, available, [config], users, auditLog] =
      await Promise.all([
        usage(null),
        plans(),
        db`select * from platform_settings where id=1`,
        db`select id, name, email, created_at, disabled, platform_admin from profiles order by created_at desc`,
        // Limit the console to administrative events. Never serialize job or guest data here.
        db`select a.id, p.name, a.created_at, b.name as business, a.action, a.details
         from audit_logs a left join profiles p on a.user_id=p.id
         left join businesses b on b.id=a.business_id
         where a.action like 'platform.%' or a.action in ('business.created','business.updated','team.invited','team.joined','team.changed','team.revoked')
         order by a.created_at desc limit 1000`,
      ]);
    return { businesses, plans: available, config, users, audit: auditLog };
  }

  const input = Object.fromEntries(form);
  return db.begin(async (sql) => {
    switch (action) {
      case "configure": {
        const body = configInput.parse(input);
        await sql`update platform_settings set ${sql(body)} where id=1`;
        await audit(sql, ctx, "platform.configured", body, null);
        break;
      }
      case "plan": {
        const { id, ...details } = planInput.parse(input);
        const [plan] =
          await sql`update plans set ${sql(details)} where id=${id} returning id`;
        if (!plan) fail("Plan not found.", 404);
        await audit(sql, ctx, "platform.plan", { id, ...details }, null);
        break;
      }
      case "subscription": {
        const { id, plan_id, status } = z
          .object({
            id: z.uuid(),
            plan_id: planInput.shape.id,
            status: z.enum(subscriptionStates),
          })
          .parse(input);
        const [plan] =
          await sql`select id from plans where id=${plan_id} for share`;
        if (!plan) fail("Choose a valid plan.");
        const [row] = await sql`update businesses set plan_id=${plan_id},
           trial_ends_at=case when ${status}='trial' and status<>'trial'
              then now() + make_interval(days => (select trial_days from platform_settings where id=1))
              else trial_ends_at end,
           status=${status}, updated_at=now() where id=${id} returning id`;
        if (!row) fail("Workspace not found.", 404);
        await audit(sql, ctx, "platform.subscription", { plan_id, status }, id);
        break;
      }
      case "account": {
        const { id, disabled } = z
          .object({
            id: z.uuid(),
            disabled: z.enum(["true", "false"]).transform((v) => v === "true"),
          })
          .parse(input);
        const [row] = await sql`update profiles set disabled=${disabled}
          where id=${id} and not platform_admin returning id`;
        if (!row) fail("This account cannot be changed.", 403);
        if (disabled) {
          await sql`delete from sessions where user_id=${id}`;
          await sql`delete from local_resets where user_id=${id}`;
        }
        await audit(sql, ctx, "platform.account", { id, disabled }, null);
        break;
      }
      default:
        fail("Unknown management action.", 404);
    }
    return { ok: true };
  });
}
