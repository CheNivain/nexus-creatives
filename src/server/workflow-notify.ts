import type { ISql as DB } from "postgres";
import type { CreativeRequest, RequestEvent } from "@/lib/workflow";
import { hash, notify, token, type Context } from "./core";
import type { Access } from "./workflow-access";

export async function guestLink(sql: DB, request: CreativeRequest, verified: boolean) {
  const secret = token();
  await sql`insert into guest_access_tokens(business_id,request_id,token_hash,verified,expires_at)
    values(${request.business_id},${request.id},${hash(secret)},${verified},now()+interval '7 days')`;
  return secret;
}

export async function informCustomer(sql: DB, ctx: Context, access: Access, title: string, text?: string) {
  const { request, customer } = access;
  const info = {
    businessId: request.business_id, requestId: request.id,
    title, body: [request.reference, request.title, text].filter(Boolean).join(" · "),
  };
  if (customer.user_id) {
    await notify(sql, {...info, userId: customer.user_id, href: "/app/requests/" + request.id});
  }
  // The only copy of the bearer outside the recipient's mailbox is the
  // encrypted delivery queue. Never put review credentials in staff responses.
  const secret = await guestLink(sql, request, true);
  await notify(sql, {
    ...info, email: customer.email,
    body: info.body + ". This private link is valid for 7 days. Please do not forward it.",
    href: ctx.origin + "/track/" + secret,
  });
}

export async function informTeam(
  sql: DB, ctx: Context, request: CreativeRequest, title: string, audience: ("owner" | "designer" | "production")[],
) {
  const recipients = await sql`select p.id,p.email from profiles p join members m on m.user_id=p.id
    where m.business_id=${request.business_id} and m.role in ${sql(audience)}
    and (m.role<>'designer' or p.id=${request.designer_id}) and not p.disabled`;
  for (const person of recipients) {
    await notify(sql, {
      businessId: request.business_id, requestId: request.id, title,
      body: request.reference + " · " + request.title,
      userId: person.id, email: person.email, href: ctx.origin + "/app/requests/" + request.id,
    });
  }
}

export async function recordEvent(
  sql: DB, ctx: Context, access: Access, kind: RequestEvent["kind"], message: string, versionId?: string,
) {
  const {request, role, customer} = access;
  const customerAction = role === "guest" || role === "customer" || role === "tracking";
  const actor = customerAction ? customer.name : ctx.user!.name;
  const userId = role === "guest" || role === "tracking" ? null : ctx.user?.id ?? null;
  await sql`insert into request_events(business_id,request_id,actor_id,actor_name,kind,message,status,version_id)
    select business_id,id,${userId},${actor},${kind},${message},status,${versionId ?? null}
    from requests where id=${request.id} and business_id=${request.business_id}`;
}
