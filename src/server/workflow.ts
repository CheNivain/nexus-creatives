import { z } from "zod";
import type { ISql as DB } from "postgres";
import {
  APPROVAL_STATEMENT, STATUS_LABELS, specsSchema, submissionSchema,
  type CreativeRequest, type Status,
} from "@/lib/workflow";
import { audit, db, fail, requireActive, requireRole, type Context } from "./core";
import { saveFile } from "./files";
import { accessRequest, productionStages, readDetail, type Access } from "./workflow-access";
import { guestLink, informCustomer, informTeam, recordEvent } from "./workflow-notify";
import { approvalPDF } from "./workflow-pdf";

export { authorizeFinanceRead } from "./workflow-access";

function specs(form: FormData) {
  const raw = z.string().max(26000).parse(form.get("specs"));
  let data: unknown;
  try { data = JSON.parse(raw); }
  catch { fail("Invalid production specifications."); }
  return specsSchema.parse(data);
}

function permit(access: Access, roles: Access["role"][], statuses?: Status[]) {
  if (!roles.includes(access.role)) fail("You do not have permission to perform this action.", 403);
  if (statuses && !statuses.includes(access.request.status)) fail("This action is unavailable at the current stage.", 409);
}

async function submit(ctx: Context, form: FormData) {
  const input = submissionSchema.parse({...Object.fromEntries(form), specs: specs(form)});
  const bid = input.business_id;
  const staff = form.get("staff") === "true";
  if (staff && requireRole(ctx, "owner").businessId !== bid) fail("Invalid workspace.", 403);
  const files = z.array(z.file()).max(10).parse(form.getAll("files"));
  if (input.specs.kind === "artwork" && !files.length) fail("Attach your existing artwork.");
  await requireActive(bid);
  return db.begin(async sql => {
    const [business] = await sql`select id,services from businesses where id=${bid} for update`;
    if (!business || !business.services.includes(input.category)) fail("Select an available service.");
    // Public submissions must not overwrite existing customer contact details,
    // nor does knowing somebody's email grant access to their existing orders.
    await sql`insert into customers (business_id,user_id,email,name,phone,company)
      values (${bid},(select id from profiles where email=${input.email} and not disabled),
      ${input.email},${input.name},${input.mobile},${input.company ?? ""})
      on conflict (business_id,email) do nothing`;
    const [customer] = await sql<(Access["customer"] & {id:string})[]>`select c.id,c.name,c.phone,c.company,c.email,p.id as user_id
      from customers c left join profiles p on p.email=c.email and not p.disabled
      where c.business_id=${bid} and c.email=${input.email}`;
    const [request] = await sql<CreativeRequest[]>`insert into requests
      (business_id,customer_id,title,category,brief,specs,due_date)
      values (${bid},${customer.id},${input.title},${input.category},${input.brief},${sql.json(input.specs)},${input.due_date ?? null})
      returning *`;
    for (const file of files) {
      const {id} = await saveFile(sql, bid, file);
      await sql`insert into request_attachments(business_id,request_id,file_id) values(${bid},${request.id},${id})`;
    }
    const access: Access = { request, customer, role: staff ? "owner" : "tracking", tokenId: null };
    await recordEvent(sql, ctx, access, "created", "Request submitted");
    await informTeam(sql, ctx, request, "New creative request", ["owner"]);
    await informCustomer(sql, ctx, access, "Request received");
    await audit(sql, ctx, "request.created", { request: request.id, staff }, bid);
    return { id: request.id, reference: request.reference, token: staff ? null : await guestLink(sql, request, false) };
  });
}

async function changeStatus(sql: DB, request: CreativeRequest, status: Status) {
  await sql`update requests set status=${status} where business_id=${request.business_id} and id=${request.id}`;
  request.status = status;
}

export async function issueQuote(sql: DB, ctx: Context, requestId: string, message: string, type?: "invoice") {
  const access = await accessRequest(sql, ctx, requestId, null, true);
  permit(access, ["owner"]);
  const req = access.request;
  if (req.status === "cancelled") fail("Request cancelled.", 409);
  if (!type) {
    if (req.status === "new") await changeStatus(sql, req, "review");
    if (["review", "awaiting_info"].includes(req.status)) await changeStatus(sql, req, "quotation");
  }
  await recordEvent(sql, ctx, access, "quote", message);
  await informCustomer(sql, ctx, access, type ? "Invoice issued" : "Quotation sent", message);
}

const text = z.string().trim().min(1, "Please add a message.").max(4000);
const management: Status[] = ["new", "review", "assigned", "designing", "quotation", "awaiting_info", "changes", "approved", "pending"];

async function transition(sql: DB, ctx: Context, access: Access, form: FormData) {
  const request = access.request;
  const target = z.enum(["review","awaiting_info","designing","cancelled","production","ready","delivery","completed"]).parse(form.get("status"));
  const message = target === "awaiting_info" ? text.parse(form.get("message")) : STATUS_LABELS[target];
  switch (target) {
    case "review": permit(access, ["owner"], ["new", "awaiting_info"]); break;
    case "awaiting_info": permit(access, ["owner"], ["review","assigned","quotation"]); break;
    case "designing": permit(access, ["designer","owner"], ["assigned","changes"]); break;
    case "cancelled": permit(access, ["owner"], management); break;
    case "production": permit(access, ["production","owner"], ["approved"]); break;
    case "ready":
    case "delivery":
      permit(access, ["production","owner"], ["production"]);
      if (target !== (request.specs.fulfilment === "delivery" ? "delivery" : "ready")) fail("Wrong fulfilment method.", 409);
      break;
    case "completed": permit(access, ["production","owner"], ["ready","delivery"]); break;
  }
  await changeStatus(sql, request, target);
  await recordEvent(sql, ctx, access, target === "awaiting_info" ? "clarification" : "status", message);
  await informCustomer(sql, ctx, access, STATUS_LABELS[target], target === "awaiting_info" ? message : undefined);
  if (productionStages.includes(target)) await informTeam(sql, ctx, request, STATUS_LABELS[target], ["owner"]);
}

async function manageRequest(sql: DB, ctx: Context, access: Access, action: string, form: FormData) {
  const {request} = access;
  const {business_id: bid, id} = request;
  permit(access, ["owner"]);
  if (action === "priority") {
    if (["completed","cancelled"].includes(request.status)) fail("Request already closed.", 409);
    const priority = z.enum(["low","normal","high","urgent"]).parse(form.get("priority"));
    const due = form.get("due_date") ? z.iso.date().parse(form.get("due_date")) : null;
    await sql`update requests set priority=${priority},due_date=${due} where business_id=${bid} and id=${id}`;
    await recordEvent(sql, ctx, access, "priority", `Priority set to ${priority} · ${due || "No deadline"}`);
  } else if (action === "specs") {
    permit(access, ["owner"], management);
    const next = specs(form);
    const [changed] = await sql`update requests set specs=${sql.json(next)},
      status=case when status in ('approved','pending') then 'changes' else status end
      where business_id=${bid} and id=${id} and specs is distinct from ${sql.json(next)}::jsonb returning status`;
    if (!changed) fail("Specifications are unchanged.");
    const message = changed.status === "changes" ? "New artwork and approval required" : "Updated production specifications";
    await recordEvent(sql, ctx, access, "specs", message);
    await informCustomer(sql, ctx, access, message);
    await informTeam(sql, ctx, request, message, ["designer"]);
  } else {
    permit(access, ["owner"], ["new", "review", "awaiting_info","quotation","assigned","designing","changes"]);
    const designerId = z.uuid().parse(form.get("designer_id"));
    const [designer] = await sql`select p.name from members m join profiles p on m.user_id=p.id
      where m.business_id=${bid} and m.user_id=${designerId} and not p.disabled and m.role='designer' for share of m`;
    if (!designer) fail("Designer unavailable.", 409);
    if (["new","awaiting_info"].includes(request.status)) await changeStatus(sql, request, "review");
    await sql`update requests set designer_id=${designerId},status='assigned' where business_id=${bid} and id=${id}`;
    await recordEvent(sql, ctx, access, "assignment", "Assigned to " + designer.name);
    await informTeam(sql, ctx, {...request,designer_id: designerId}, "New assignment", ["designer"]);
  }
}

async function submitArtwork(sql: DB, ctx: Context, access: Access, form: FormData) {
  permit(access, ["designer"], ["assigned","designing","changes"]);
  const {request} = access;
  const {business_id: bid, id} = request;
  const message = z.string().trim().max(4000).parse(form.get("message") ?? "");
  const file = await saveFile(sql, bid, z.file().parse(form.get("file")));
  if (request.status === "assigned") await changeStatus(sql, request, "designing");
  const [version] = await sql`insert into artwork_versions(business_id,request_id,file_id,designer_id,number,message,specs)
    select ${bid},${id},${file.id},${request.designer_id},coalesce(max(number),0)+1,${message},${sql.json(request.specs)}
    from artwork_versions where business_id=${bid} and request_id=${id}
    returning id,number`;
  await recordEvent(sql, ctx, access, "artwork", `Submitted version ${version.number} for review`, version.id);
  await informCustomer(sql, ctx, access, "Artwork ready for review", `Version ${version.number}`);
  await informTeam(sql, ctx, request, "Artwork submitted", ["owner"]);
}

async function review(sql: DB, ctx: Context, access: Access, action: string, form: FormData) {
  permit(access, ["customer","guest"], ["pending"]);
  const {request, customer, role, tokenId} = access;
  const {business_id: bid, id} = request;
  const versionId = z.uuid().parse(form.get("version_id"));
  const [latest] = await sql`select v.id,v.number,v.file_id,f.checksum from artwork_versions v
    join files f on f.id=v.file_id and f.business_id=v.business_id
    where v.business_id=${bid} and v.request_id=${id} order by v.number desc limit 1`;
  if (!latest || latest.id !== versionId) fail("This version is outdated. Review the latest proof.", 409);
  if (action === "revise") {
    const message = text.parse(form.get("message"));
    await changeStatus(sql, request, "changes");
    await recordEvent(sql, ctx, access, "revision", message, versionId);
    await informTeam(sql, ctx, request, "Changes requested", ["owner","designer"]);
  } else {
    const statement = z.literal(APPROVAL_STATEMENT).parse(form.get("statement"));
    const actor = role === "customer" ? ctx.user!.id : null;
    await sql`insert into approvals (business_id,request_id,version_id,file_id,checksum,customer_email,customer_name,
      actor_id,token_id,statement,specs)
      values (${bid},${id},${versionId},${latest.file_id},${latest.checksum},${customer.email},${customer.name},
        ${actor},${tokenId},${statement},${sql.json(request.specs)})`;
    await recordEvent(sql, ctx, access, "approval", `Approved version ${latest.number} for production`, versionId);
    await informTeam(sql, ctx, request, "Artwork approved", ["owner","designer","production"]);
    await informCustomer(sql, ctx, access, "Artwork approved for production", `Version ${latest.number}`);
  }
}

async function comment(sql: DB, ctx: Context, access: Access, form: FormData) {
  permit(access, ["designer", "owner", "customer", "guest"]);
  const message = text.parse(form.get("message"));
  const { request, role } = access;
  if (request.status === "cancelled") fail("Request cancelled.", 409);
  const internal = role === "owner" || role === "designer";
  if (request.status === "awaiting_info" && role !== "designer") {
    await changeStatus(sql, request, "review");
    await recordEvent(sql, ctx, access, "status", STATUS_LABELS.review);
  }
  await recordEvent(sql, ctx, access, "comment", message);
  if (internal) await informCustomer(sql, ctx, access, "New comment from your studio");
  await informTeam(sql, ctx, request, internal ? "New comment" : "Customer feedback received", ["owner","designer"]);
}

async function mutate(sql: DB, ctx: Context, action: string, form: FormData, access: Access) {
  const {request, role} = access;
  if (request.revision !== z.coerce.number().int().positive().parse(form.get("revision"))) {
    fail("This request changed. Refresh it before continuing.", 409);
  }
  switch (action) {
    case "wake":
      permit(access, ["tracking","customer","guest","owner"]);
      await informCustomer(sql, ctx, access, "Your private request link");
      break;
    case "revoke":
      permit(access, ["owner"]);
      await sql`update guest_access_tokens set revoked_at=now() where request_id=${request.id}
        and business_id=${request.business_id} and revoked_at is null`;
      break;
    case "transition": await transition(sql, ctx, access, form); break;
    case "priority":
    case "specs":
    case "assign": await manageRequest(sql, ctx, access, action, form); break;
    case "artwork": await submitArtwork(sql, ctx, access, form); break;
    case "approve":
    case "revise": await review(sql, ctx, access, action, form); break;
    case "comment": await comment(sql, ctx, access, form); break;
    default: fail("Unknown workflow action.", 404);
  }
  await audit(sql, ctx, "request." + action, {
    request: request.id, role, revision: request.revision, guest_access: access.tokenId,
    ...((action === "approve" || action === "revise") && {version: form.get("version_id")}),
  }, request.business_id);
  return {ok:true};
}

export async function workflow(ctx: Context, action: string, form: FormData): Promise<unknown> {
  if (action === "submit") return submit(ctx, form);
  const id = z.uuid().nullable().parse(form.get("id"));
  const secret = z.string().nullable().parse(form.get("token"));
  return db.begin(async sql => {
    const write = action !== "detail" && action !== "approval-pdf";
    const access = await accessRequest(sql, ctx, id, secret, write);
    const [active] = await sql`select 1 from businesses where id=${access.request.business_id}
      and (status='active' or (status='trial' and trial_ends_at>now()))`;
    if (!active) fail("This workspace is currently unavailable.", 403);
    if (action === "detail") return readDetail(sql, access);
    if (action === "approval-pdf") {
      permit(access, ["owner", "designer", "production", "guest", "customer"]);
      const approvalId = z.uuid().parse(form.get("approval_id"));
      return approvalPDF(sql, access, approvalId);
    }
    return mutate(sql, ctx, action, form, access);
  });
}
