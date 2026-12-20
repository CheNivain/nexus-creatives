import type { Session } from "@/lib/types";
import { db, fail, requireActive, type Context } from "./core";
import { fileInfo } from "./files";
import { z } from "zod";

export async function workspace(ctx: Context, action: string, form: FormData) {
  const { user, role, businessId } = ctx;
  if (!user) fail("Sign in first.", 401);
  if (action === "read") {
    const id = String(form.get("id"));
    await db`update notifications set read_at=now() where user_id=${user.id} and read_at is null
     ${businessId ? db`and business_id=${businessId}` : db``} ${id === "all" ? db`` : db`and id=${z.uuid().parse(id)}`}`;
    return { ok: true };
  }
  if (action !== "list" || role === "platform" || !role)
    fail("Unavailable.", 403);
  if (businessId) await requireActive(businessId);
  const scope =
    role === "customer"
      ? db`c.email=${user.email} and not exists(select 1 from members m where m.user_id=${user.id} and m.business_id=r.business_id)`
      : role === "owner"
        ? db`r.business_id=${businessId}`
        : role === "designer"
          ? db`r.business_id=${businessId} and r.designer_id=${user.id}`
          : db`r.business_id=${businessId} and r.status in ('approved','production','ready','delivery','completed')`;
  const rows =
    await db`select r.id,r.title,r.reference,r.due_date,r.status,r.priority,r.category,r.created_at,r.updated_at,
  c.name as customer,p.name as designer,b.name as studio,b.slug, v.number, f.id as file_id,f.mime,f.checksum,f.name as file_name,f.size
  from requests r join businesses b on b.id=r.business_id join customers c on c.id=r.customer_id and c.business_id=r.business_id
  left join profiles p on p.id=r.designer_id
  left join lateral(select number,file_id from artwork_versions where business_id=r.business_id and request_id=r.id order by number desc limit 1)v on true
  left join files f on f.id=v.file_id and f.business_id=r.business_id
  where ${scope} and (b.status='active' or (b.status='trial' and b.trial_ends_at>now()))
  order by r.created_at desc`;
  const requests = rows.map(
    ({ file_id, mime, checksum, file_name, size, ...r }) => ({
      ...r,
      file: file_id
        ? fileInfo({ id: file_id, mime, checksum, name: file_name, size })
        : null,
    }),
  );
  const [financial] =
    role === "owner"
      ? await db`select (select coalesce(sum(outstanding),0)::float8 from invoice_totals where business_id=${businessId}) as outstanding,
 (select coalesce(sum(amount),0)::float8 from payments where business_id=${businessId} and verified_at is not null and paid_at>=date_trunc('month',now() at time zone 'Asia/Colombo')::date) as revenue`
      : [];
  return { requests, financial };
}
export async function navigation({ user, role, business }: Session) {
  const memberships =
    await db`select b.id,b.name from businesses b join members m on b.id=m.business_id where m.user_id=${user.id} order by b.name`;
  const notifications =
    role === "platform"
      ? []
      : await db`select n.* from notifications n where n.user_id=${user.id}
 and ${business ? db`n.business_id=${business.id}` : db`not exists(select 1 from members m where m.user_id=n.user_id and m.business_id=n.business_id) and exists(select 1 from requests r join customers c on r.customer_id=c.id where r.id=n.request_id and c.email=${user.email} and r.business_id=n.business_id)`} order by n.created_at desc limit 200`;
  return JSON.parse(JSON.stringify({ memberships, notifications }));
}
