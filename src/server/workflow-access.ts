import { z } from "zod";
import type { ISql as DB } from "postgres";
import type { Approval, ArtworkVersion, CreativeRequest, RequestDetail, RequestEvent } from "@/lib/workflow";
import { fail, hash, type Context } from "./core";
import { getFile } from "./files";

export interface Access {
  request: CreativeRequest;
  role: RequestDetail["role"];
  tokenId: string | null;
  customer: NonNullable<RequestDetail["customer"]> & { user_id: string | null };
}
export const productionStages = ["approved", "production", "ready", "delivery", "completed"];

function denied(): never {
  return fail("Request unavailable. Check your account or ask the studio for a fresh link.", 404);
}

// Resolve the bearer only to a pointer. Revalidate expiry, ownership and
// revocation after taking the request lock to serialize changes with revocation.
export async function accessRequest(
  sql: DB, ctx: Context, requestId?: string | null, guestToken?: string | null, write = false,
): Promise<Access> {
  if (!guestToken && (!ctx.user || ctx.user.disabled)) denied();
  const digest = guestToken ? hash(z.string().min(32).max(256).parse(guestToken)) : null;
  let businessId: string | null = ctx.businessId;
  if (digest) {
    const [link] = await sql`select business_id, request_id from guest_access_tokens
      where token_hash=${digest} and revoked_at is null and expires_at>clock_timestamp()`;
    if (!link || (requestId && requestId !== link.request_id)) denied();
    requestId = link.request_id;
    businessId = link.business_id;
  } else if (ctx.role === "customer") {
    // Customers can have orders at several different studios.
    businessId = null;
  } else if (!businessId || ctx.role === "platform") denied();
  const id = z.uuid().parse(requestId);
  const [request] = await sql<CreativeRequest[]>`select r.* from requests r
    join customers c on r.customer_id=c.id and c.business_id=r.business_id
    where r.id=${id} and ${businessId ? sql`r.business_id=${businessId}` : sql`c.email=${ctx.user!.email}`}
    ${write ? sql`for update of r` : sql`for share of r`}`;
  if (!request) denied();
  const [customer] = await sql<Access["customer"][]>`select c.name,c.email,c.company,c.phone,p.id as user_id
    from customers c left join profiles p on c.email=p.email and not p.disabled
    where c.business_id=${request.business_id} and c.id=${request.customer_id}`;
  let role: Access["role"];
  let tokenId = null;
  if (digest) {
    const [link] = await sql`select id,verified from guest_access_tokens where request_id=${id}
      and token_hash=${digest} and business_id=${request.business_id}
      and revoked_at is null and expires_at>clock_timestamp()`;
    if (!link) denied();
    role = link.verified ? "guest" : "tracking";
    tokenId = link.id;
  } else {
    const staffRole = ctx.role;
    if (staffRole !== "customer" && staffRole !== "designer" && staffRole !== "owner" && staffRole !== "production") denied();
    role = staffRole;
    if (role === "customer") {
      if (customer.email !== ctx.user!.email || customer.user_id !== ctx.user!.id) denied();
    } else {
      const [staff] = await sql`select 1 from members where business_id=${request.business_id}
        and user_id=${ctx.user!.id} and role=${role}`;
      if (!staff) denied();
      if (role === "designer" && request.designer_id !== ctx.user!.id) denied();
      if (role === "production" && !productionStages.includes(request.status)) denied();
    }
  }
  // Even possession of a forwarded link never grants staff the customer role.
  if (role === "guest" || role === "customer") {
    const [conflict] = await sql`select 1 from profiles p left join members m
      on m.business_id=${request.business_id} and m.user_id=p.id
      where (p.email=${customer.email} or p.id=${ctx.user?.id ?? null})
      and (m.user_id is not null or p.platform_admin or p.disabled)`;
    if (conflict) denied();
  }
  return { request, role, tokenId, customer };
}

export async function authorizeFinanceRead(sql: DB, ctx: Context, requestId: string, guestToken?: string) {
  const { request, role } = await accessRequest(sql, ctx, requestId, guestToken);
  if (role !== "owner" && role !== "customer" && role !== "guest") denied();
  return { id: request.id, business_id: request.business_id };
}

export async function readDetail(sql: DB, access: Access): Promise<RequestDetail> {
  const { request, role } = access;
  const { business_id: bid, id } = request;
  const [brand] = await sql`select name,slug,color,phone,email,whatsapp,logo_id from businesses where id=${bid}`;
  const business = {
    name: brand.name, slug: brand.slug, color: brand.color, phone: brand.phone, email: brand.email,
    whatsapp: brand.whatsapp, logo: brand.logo_id ? await getFile(sql, bid, brand.logo_id) : null,
  };
  // The immediately displayed confirmation link proves possession of the
  // submitting browser only. Never send files, contact data or comments here.
  if (role === "tracking") {
    return {
      business, role, customer: null, designer_name: null, versions: [], approvals: [],
      designers: [], events: [], attachments: [],
      request: {
        ...request, designer_id: null, customer_id: "", brief: "", category: "", due_date: null, priority: "normal",
        specs: { kind: "design", unit: "mm", quantity: 0, fulfilment: "collection" },
      },
    };
  }
  const [designer] = await sql`select name from profiles where id=${request.designer_id}`;
  const designers = role === "owner" ? await sql<RequestDetail["designers"]>`select p.id,p.name
    from profiles p join members m on p.id=m.user_id
    where m.business_id=${bid} and m.role='designer' and not p.disabled order by p.name` : [];
  const versions = await sql<Omit<ArtworkVersion, "file">[]>`
    select v.id,v.number,v.message,v.file_id,v.designer_id,p.name designer_name,v.created_at,v.specs
    from artwork_versions v join profiles p on p.id=v.designer_id
    where v.business_id=${bid} and v.request_id=${id}
    order by v.number desc ${role === "production" ? sql`limit 1` : sql``}`;
  const approvals = await sql<Approval[]>`
    select a.id,a.version_id,a.file_id,a.checksum,a.customer_name,a.customer_email,a.statement,a.specs,a.created_at
    from approvals a join artwork_versions v on v.id=a.version_id
    where a.business_id=${bid} and a.request_id=${id}
    order by v.number desc ${role === "production" ? sql`limit 1` : sql``}`;
  if (role === "production" && (!approvals[0] || approvals[0].file_id !== versions[0]?.file_id)) denied();
  const attachments = role === "production" ? [] : await sql`select file_id from request_attachments
    where business_id=${bid} and request_id=${id}`;
  const events = await sql<RequestEvent[]>`select id,actor_name,kind,message,status,version_id,created_at
    from request_events where business_id=${bid} and request_id=${id}
    ${role === "designer" ? sql`and kind<>'quote'` : sql``}
    ${role === "production" ? sql`and kind in ('approval','status')` : sql``}
    order by created_at,id`;
  const {name, email, phone, company} = access.customer;
  return {
    request, role, business, customer: {name,email,phone,company}, designers, designer_name: designer?.name ?? null,
    approvals, events,
    versions: await Promise.all(versions.map(async v => ({...v, file: await getFile(sql, bid, v.file_id)}))),
    attachments: await Promise.all(attachments.map(a => getFile(sql, bid, a.file_id))),
  };
}
