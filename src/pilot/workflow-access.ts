import { fail, hash } from "@/server/core";
import { renderApproval } from "@/server/workflow-pdf";
import type { Customer } from "@/lib/types";
import type { RequestDetail } from "@/lib/workflow";
import { fileInfo, requireActive, requireRole, now } from "./helpers";
import type { Context, Job, State } from "./types";
import { requireGuest } from "./guest";
import { isApproved, type Actor } from "./workflow-rules";

export type Access = { job: Job; role: Actor; customer: Customer };
function denied(): never {
  fail("Request unavailable. Check your account or private review link.", 404);
}

export function access(
  s: State,
  ctx: Context,
  id: string | null,
  guestToken: string | null,
): Access {
  if (ctx.user?.disabled || ctx.user?.platform_admin || ctx.role === "platform")
    denied();
  // Guest requests carry a public order ID in the existing token field.
  // Bare links and legacy customer sessions cannot read an order.
  const job = s.jobs.find((j) => j.request.id === (guestToken ?? id));
  if (!job || (id && job.request.id !== id)) denied();
  const { request, versions, approvals } = job;
  const bid = request.business_id;
  const customer = s.customers.find(
    (c) => c.business_id === bid && c.id === request.customer_id,
  );
  if (!customer) denied();
  const role = guestToken ? "guest" : ctx.role;
  if (role === "customer") denied();
  if (role === "guest") {
    if (
      !ctx.guestSession ||
      job.guestSessionHash !== hash(ctx.guestSession) ||
      job.expires <= now()
    )
      denied();
    requireGuest(s, ctx, bid);
    if (
      s.members.some(
        (m) =>
          m.business_id === bid &&
          (m.user_id === ctx.user?.id || m.user_id === customer.user_id),
      )
    )
      denied();
    if (
      s.profiles.some(
        (p) => p.id === customer.user_id && (p.disabled || p.platform_admin),
      )
    )
      denied();
  } else {
    if (!ctx.user || ctx.businessId !== bid || !role) denied();
    requireRole(s, ctx, role);
    if (role === "designer" && request.designer_id !== ctx.user.id) denied();
    if (
      role === "production" &&
      !isApproved(request, versions[0], approvals[0])
    )
      denied();
  }
  requireActive(s, bid);
  return { job, customer, role };
}

export function designers(s: State, bid: string) {
  const ids = new Set(
    s.members
      .filter((m) => m.role === "designer" && m.business_id === bid)
      .map((m) => m.user_id),
  );
  return s.profiles
    .filter((p) => !p.disabled && !p.platform_admin && ids.has(p.id))
    .map(({ id, name }) => ({ id, name }));
}

export function detail(
  s: State,
  { job, role, customer }: Access,
): RequestDetail {
  const { request, versions, events, approvals, attachments } = job;
  const brand = s.businesses.find((b) => b.id === request.business_id);
  if (!brand) denied();
  const logo = s.files.find(
    (f) => f.business_id === brand.id && f.id === brand.logo_id,
  );
  const { name, slug, phone, whatsapp, email, color } = brand;
  const production = role === "production";
  return {
    role,
    request,
    business: {
      name,
      slug,
      phone,
      whatsapp,
      email,
      color,
      logo: logo ? fileInfo(logo) : null,
    },
    customer: {
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      company: customer.company,
    },
    designer_name:
      s.profiles.find((p) => p.id === request.designer_id)?.name ?? null,
    designers: role === "owner" ? designers(s, brand.id) : [],
    approvals: production ? approvals.slice(0, 1) : approvals,
    attachments: production ? [] : attachments.map((f) => fileInfo(f)),
    versions: (production ? versions.slice(0, 1) : versions).map((v) => ({
      ...v,
      file: fileInfo(v.file),
    })),
    events: events.filter((e) =>
      production
        ? ["approval", "status"].includes(e.kind)
        : role !== "designer" || e.kind !== "quote",
    ),
  };
}

export function pdf(s: State, { job, role }: Access, id: string) {
  const approval = job.approvals.find((a) => a.id === id);
  const version = job.versions.find((v) => v.id === approval?.version_id);
  const studio = s.businesses.find((b) => b.id === job.request.business_id);
  if (!approval || !version || !studio) denied();
  const current = isApproved(job.request, job.versions[0], approval);
  if (role === "production" && !current) denied();
  return renderApproval(job.request, {
    ...approval,
    current,
    business_name: studio.name,
    number: version.number,
    file_name: version.file.name,
    verified_by:
      approval.via === "link"
        ? "One-time order link (customer identity not verified)"
        : approval.via === "pin"
          ? "Private review link + PIN"
          : "Customer account",
  });
}
