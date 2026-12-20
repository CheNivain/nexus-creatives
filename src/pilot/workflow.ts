import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  APPROVAL_STATEMENT,
  STATUS_LABELS,
  submissionSchema,
  type RequestEvent,
} from "@/lib/workflow";
import { fail, hash, token } from "@/server/core";
import { matches, passwordHash } from "@/server/password";
import type { State, Context, Job } from "./types";
import {
  audit,
  now,
  notify,
  requireActive,
  requireRole,
  saveFile,
} from "./helpers";
import {
  note,
  parseSpecs,
  transition,
  editable,
  isApproved,
  permit,
} from "./workflow-rules";
import { access, designers, detail, pdf, type Access } from "./workflow-access";
export { access };
const pin = z.string().regex(/^\d{6}$/, "Choose a six-digit approval PIN.");
type Audience = ("owner" | "production" | "designer" | "customer")[];

function event(
  s: State,
  ctx: Context,
  { job, role, customer }: Access,
  kind: RequestEvent["kind"],
  message: string,
  audience: Audience = [],
  title = message,
  version_id: string | null = null,
) {
  const r = job.request;
  const actor_name =
    role === "customer" || role === "guest" ? customer.name : ctx.user!.name;
  r.updated_at = now();
  r.revision++;
  job.events.push({
    id: randomUUID(),
    kind,
    actor_name,
    message,
    status: r.status,
    version_id,
    created_at: r.updated_at,
  });
  const people = s.members
    .filter(
      (m) =>
        m.business_id === r.business_id &&
        audience.includes(m.role) &&
        (m.role !== "designer" || m.user_id === r.designer_id),
    )
    .map((m) => m.user_id);
  if (audience.includes("customer") && customer.user_id)
    people.push(customer.user_id);
  for (const userId of new Set(people))
    notify(s, {
      userId,
      businessId: r.business_id,
      requestId: r.id,
      title,
      body: r.reference + " · " + r.title,
      href: "/app/requests/" + r.id,
    });
  audit(
    s,
    ctx,
    "request." + kind,
    { id: r.id, role, status: r.status, revision: r.revision, version_id },
    r.business_id,
  );
}

function colomboMonth(date: string) {
  return new Date(Date.parse(date) + 330 * 60000).toISOString().slice(0, 7);
}
async function submit(s: State, ctx: Context, form: FormData) {
  const input = submissionSchema.parse({
    ...Object.fromEntries(form),
    specs: parseSpecs(form),
  });
  const bid = input.business_id;
  const staff = form.get("staff") === "true";
  const business = s.businesses.find((b) => b.id === bid);
  if (!business || !business.services.includes(input.category))
    fail("Choose an available service.");
  requireActive(s, bid);
  if (staff && requireRole(s, ctx, "owner").businessId !== bid)
    fail("Invalid workspace.", 403);
  if (
    !staff &&
    (ctx.user?.platform_admin ||
      s.members.some(
        (m) => m.business_id === bid && m.user_id === ctx.user?.id,
      ))
  )
    fail("Use the staff request form or ask the customer to submit.", 403);
  const registered = s.profiles.find((p) => p.email === input.email);
  if (
    registered &&
    (registered.disabled ||
      registered.platform_admin ||
      s.members.some(
        (m) => m.business_id === bid && m.user_id === registered.id,
      ))
  ) {
    fail("Use a customer contact outside the studio team.", 403);
  }
  const created = now(),
    month = colomboMonth(created);
  const plan = s.plans.find((p) => p.id === business.plan_id);
  if (
    !plan ||
    s.jobs.filter(
      (j) =>
        j.request.business_id === bid &&
        colomboMonth(j.request.created_at) === month,
    ).length >= plan.request_limit
  )
    fail("Monthly request allowance reached.", 409);
  const approvalPin = staff ? null : pin.parse(form.get("pin"));
  const files = z.array(z.file()).max(10).parse(form.getAll("files"));
  if (input.specs.kind === "artwork" && !files.length)
    fail("Attach your existing artwork.");
  const userId =
    ctx.user?.email === input.email && ctx.role === "customer"
      ? ctx.user.id
      : null;
  // Never grant rights to a guest or prior request by matching an unverified email.
  let customer = s.customers.find(
    (c) =>
      c.business_id === bid &&
      c.user_id &&
      c.email === input.email &&
      (staff || c.user_id === userId),
  );
  if (
    staff &&
    (!customer ||
      !s.jobs.some(
        (j) =>
          j.request.customer_id === customer?.id &&
          j.request.business_id === bid,
      ))
  )
    fail(
      "Only previous signed-in customers can be selected. Share the public portal for a new request.",
    );
  if (!customer) {
    customer = {
      id: randomUUID(),
      business_id: bid,
      user_id: userId,
      name: input.name,
      email: input.email,
      company: input.company ?? "",
      phone: input.mobile,
      created_at: created,
    };
    s.customers.push(customer);
  }
  const secret = staff ? null : token();
  const number = s.jobs.filter((j) => j.request.business_id === bid).length + 1;
  const job: Job = {
    guestHash: secret ? hash(secret) : null,
    guestPin: approvalPin ? await passwordHash(approvalPin) : null,
    expires: new Date(Date.now() + 7 * 86400000).toISOString(),
    attachments: [],
    versions: [],
    approvals: [],
    events: [],
    request: {
      id: randomUUID(),
      reference:
        "NC-" + month.slice(0, 4) + "-" + String(number).padStart(4, "0"),
      business_id: bid,
      customer_id: customer.id,
      title: input.title,
      category: input.category,
      brief: input.brief,
      specs: input.specs,
      due_date: input.due_date ?? null,
      priority: "normal",
      designer_id: null,
      status: "new",
      revision: 0,
      created_at: created,
      updated_at: created,
    },
  };
  for (const file of files) job.attachments.push(await saveFile(s, bid, file));
  s.jobs.unshift(job);
  event(
    s,
    ctx,
    { job, customer, role: staff ? "owner" : "guest" },
    "created",
    "Request submitted",
    ["owner", "customer"],
    "New creative request",
  );
  return {
    id: job.request.id,
    reference: job.request.reference,
    token: secret,
  };
}

export function issueQuote(
  s: State,
  ctx: Context,
  job: Job,
  message: string,
  type?: "invoice",
) {
  const a = access(s, ctx, job.request.id, null);
  const r = a.job.request;
  permit(a.role, r.status, ["owner"]);
  if (r.status === "cancelled") fail("Request cancelled.", 409);
  if (!type && ["new", "review", "awaiting_info"].includes(r.status))
    r.status = "quotation";
  event(
    s,
    ctx,
    a,
    "quote",
    message,
    ["customer"],
    type ? "Invoice issued" : "Quotation sent",
  );
}

async function review(
  s: State,
  ctx: Context,
  a: Access,
  action: string,
  form: FormData,
) {
  const { job, role, customer } = a;
  const { versions, request: r, approvals } = job;
  permit(role, r.status, ["guest", "customer"], ["pending"]);
  const proof = versions[0];
  if (
    !proof ||
    proof.id !== form.get("version_id") ||
    !isDeepStrictEqual(proof.specs, r.specs) ||
    approvals.some((v) => v.version_id === proof.id)
  )
    fail("Review the latest proof before continuing.", 409);
  if (action === "revise") {
    const text = note.parse(form.get("message"));
    r.status = "changes";
    event(
      s,
      ctx,
      a,
      "revision",
      text,
      ["owner", "designer"],
      "Changes requested",
      proof.id,
    );
    return;
  }
  const statement = z.literal(APPROVAL_STATEMENT).parse(form.get("statement"));
  if (
    role === "guest" &&
    (!job.guestPin ||
      !(await matches(pin.parse(form.get("pin")), job.guestPin)))
  )
    fail("Incorrect approval PIN.", 403);
  const file = s.files.find(
    (f) => f.business_id === r.business_id && f.id === proof.file_id,
  );
  if (
    !file ||
    file.id !== proof.file.id ||
    file.checksum !== proof.file.checksum
  )
    fail("File integrity check failed.", 409);
  approvals.unshift({
    id: randomUUID(),
    via: role === "guest" ? "pin" : "account",
    version_id: proof.id,
    file_id: file.id,
    checksum: file.checksum,
    customer_email: customer.email,
    customer_name: customer.name,
    statement,
    specs: structuredClone(proof.specs),
    created_at: now(),
  });
  r.status = "approved";
  event(
    s,
    ctx,
    a,
    "approval",
    "Approved version " + proof.number + " for production",
    ["owner", "designer", "production", "customer"],
    "Artwork approved",
    proof.id,
  );
}
export async function workflow(
  s: State,
  ctx: Context,
  action: string,
  form: FormData,
): Promise<unknown> {
  if (action === "submit") return submit(s, ctx, form);
  const a = access(
    s,
    ctx,
    z.uuid().nullable().parse(form.get("id")),
    z.string().min(32).max(256).nullable().parse(form.get("token")),
  );
  if (action === "detail") return detail(s, a);
  if (action === "approval-pdf")
    return pdf(s, a, z.uuid().parse(form.get("approval_id")));
  const { job, role } = a;
  const { request: r, versions, approvals } = job;
  if (
    r.revision !==
    z.coerce.number().int().positive().parse(form.get("revision"))
  )
    fail("Request changed. Refresh before continuing.", 409);
  switch (action) {
    case "wake":
      fail("Email delivery is unavailable. Keep your original link.");
    case "revoke":
      permit(role, r.status, ["owner"]);
      job.guestHash = null;
      job.guestPin = null;
      event(s, ctx, a, "status", "Private link revoked");
      break;
    case "transition": {
      const target = transition(
        form,
        r,
        role,
        isApproved(r, versions[0], approvals[0]),
      );
      const ask = target === "awaiting_info";
      const message = ask
        ? note.parse(form.get("message"))
        : STATUS_LABELS[target];
      r.status = target;
      event(
        s,
        ctx,
        a,
        ask ? "clarification" : "status",
        message,
        ["customer", "owner"],
        STATUS_LABELS[target],
      );
      break;
    }
    case "assign": {
      permit(
        role,
        r.status,
        ["owner"],
        [
          "new",
          "review",
          "assigned",
          "designing",
          "changes",
          "awaiting_info",
          "quotation",
        ],
      );
      const designer = designers(s, r.business_id).find(
        (d) => d.id === form.get("designer_id"),
      );
      if (!designer) fail("Designer unavailable.", 409);
      r.designer_id = designer.id;
      r.status = "assigned";
      event(
        s,
        ctx,
        a,
        "assignment",
        "Assigned to " + designer.name,
        ["designer"],
        "New assignment",
      );
      break;
    }
    case "priority":
      permit(role, r.status, ["owner"]);
      if (["completed", "cancelled"].includes(r.status))
        fail("Request already closed.", 409);
      r.priority = z
        .enum(["normal", "low", "high", "urgent"])
        .parse(form.get("priority"));
      r.due_date = form.get("due_date")
        ? z.iso.date().parse(form.get("due_date"))
        : null;
      event(
        s,
        ctx,
        a,
        "priority",
        "Priority set to " + r.priority + " · " + (r.due_date || "No deadline"),
        ["designer"],
      );
      break;
    case "specs": {
      permit(role, r.status, ["owner"], editable);
      const specs = parseSpecs(form);
      if (isDeepStrictEqual(r.specs, specs))
        fail("Specifications are unchanged.");
      r.specs = specs;
      if (["approved", "pending"].includes(r.status)) r.status = "changes";
      event(
        s,
        ctx,
        a,
        "specs",
        r.status === "changes"
          ? "New artwork and approval required"
          : "Updated production specifications",
        ["designer", "customer"],
      );
      break;
    }
    case "artwork": {
      permit(
        role,
        r.status,
        ["designer"],
        ["assigned", "designing", "changes"],
      );
      const message = z
        .string()
        .trim()
        .max(4000)
        .parse(form.get("message") ?? "");
      const file = await saveFile(
        s,
        r.business_id,
        z.file().parse(form.get("file")),
      );
      const id = randomUUID(),
        number = versions.length + 1;
      versions.unshift({
        id,
        file_id: file.id,
        file,
        number,
        message,
        specs: structuredClone(r.specs),
        created_at: now(),
        designer_id: ctx.user!.id,
        designer_name: ctx.user!.name,
      });
      r.status = "pending";
      event(
        s,
        ctx,
        a,
        "artwork",
        "Submitted version " + number + " for review",
        ["owner", "customer"],
        "Artwork ready for review",
        id,
      );
      break;
    }
    case "revise":
    case "approve":
      await review(s, ctx, a, action, form);
      break;
    case "comment": {
      permit(role, r.status, ["customer", "designer", "guest", "owner"]);
      if (r.status === "cancelled") fail("Request cancelled.", 409);
      const message = note.parse(form.get("message"));
      if (r.status === "awaiting_info" && role !== "designer")
        r.status = "review";
      event(
        s,
        ctx,
        a,
        "comment",
        message,
        role === "guest" || role === "customer"
          ? ["designer", "owner"]
          : ["customer"],
        "New comment",
      );
      break;
    }
    default:
      fail("Unknown workflow action.", 404);
  }
  return { ok: true };
}
