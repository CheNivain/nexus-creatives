import { z } from "zod";
import {
  configInput,
  planInput,
  subscriptionStates,
  type Usage,
} from "@/lib/manage";
import type { Business } from "@/lib/types";
import { fail } from "@/server/core";
import { audit, now } from "./helpers";
import type { State, Context } from "./types";

export function trialEnd(s: State) {
  return new Date(Date.now() + 86400000 * s.config.trial_days).toISOString();
}

export function usage(s: State, b: Business): Usage {
  const from = new Date(Date.now() - 30 * 86400000).toISOString();
  const month = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
  const jobs = s.jobs.filter((j) => j.request.business_id === b.id);
  const files = s.files.filter((f) => f.business_id === b.id);
  const uploads = files.filter((f) => f.created_at >= from);
  const volume_30d = uploads.reduce((sum, f) => sum + f.size, 0);
  return {
    id: b.id,
    name: b.name,
    slug: b.slug,
    created_at: b.created_at,
    status: b.status,
    plan_id: b.plan_id,
    trial_ends_at: b.trial_ends_at,
    seats: s.members.filter((m) => m.business_id === b.id).length,
    requests: jobs.filter((j) =>
      new Date(Date.parse(j.request.created_at) + 330 * 60_000)
        .toISOString()
        .startsWith(month),
    ).length,
    orders_30d: jobs.filter((j) => j.request.created_at >= from).length,
    bytes: files.reduce((sum, f) => sum + f.size, 0),
    uploads_30d: uploads.length,
    volume_30d,
    average_file: uploads.length ? volume_30d / uploads.length : 0,
  };
}

export function platform(
  s: State,
  ctx: Context,
  action: string,
  form: FormData,
) {
  if (!ctx.user?.platform_admin || ctx.user.disabled)
    fail("Platform access required.", 403);
  const input = Object.fromEntries(form);
  switch (action) {
    case "platform": {
      const businesses = s.businesses
        .map((b) => usage(s, b))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
      const users = s.profiles.map(
        ({ id, name, email, created_at, disabled, platform_admin }) => ({
          id,
          name,
          email,
          created_at,
          disabled,
          platform_admin,
        }),
      );
      const logs = s.audit
        .filter(
          (l) =>
            l.action.startsWith("platform.") ||
            [
              "business.created",
              "business.updated",
              "team.invited",
              "team.joined",
              "team.changed",
              "team.revoked",
            ].includes(l.action),
        )
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 1000)
        .map(({ id, action, created_at, user_id, business_id, details }) => ({
          id,
          action,
          created_at,
          details,
          name: users.find((u) => u.id === user_id)?.name ?? null,
          business: businesses.find((b) => b.id === business_id)?.name ?? null,
        }));
      return {
        businesses,
        users,
        plans: s.plans,
        config: s.config,
        audit: logs,
      };
    }
    case "configure": {
      const next = configInput.parse(input);
      if (next.max_file_mb > 3) fail("Pilot uploads are limited to 3 MB.");
      Object.assign(s.config, next);
      audit(s, ctx, "platform.configured", next, null);
      break;
    }
    case "plan": {
      const next = planInput.parse(input);
      const existing = s.plans.find((p) => p.id === next.id);
      if (!existing) fail("Plan not found.", 404);
      Object.assign(existing, next);
      audit(s, ctx, "platform.plan", next, null);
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
      if (!s.plans.some((p) => p.id === plan_id)) fail("Choose a valid plan.");
      const business = s.businesses.find((b) => b.id === id);
      if (!business) fail("Workspace not found.", 404);
      if (status === "trial" && business.status !== "trial")
        business.trial_ends_at = trialEnd(s);
      Object.assign(business, { status, plan_id, updated_at: now() });
      audit(s, ctx, "platform.subscription", { plan_id, status }, id);
      break;
    }
    case "account": {
      const { id, disabled } = z
        .object({
          id: z.uuid(),
          disabled: z.enum(["true", "false"]).transform((v) => v === "true"),
        })
        .parse(input);
      const user = s.profiles.find((p) => p.id === id && !p.platform_admin);
      if (!user) fail("This account cannot be changed.", 403);
      user.disabled = disabled;
      if (disabled) s.sessions = s.sessions.filter((row) => row.user_id !== id);
      audit(s, ctx, "platform.account", { id, disabled }, null);
      break;
    }
    default:
      fail("Unknown management action.", 404);
  }
  return { ok: true };
}
