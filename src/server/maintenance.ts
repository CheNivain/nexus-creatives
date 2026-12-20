import type { Sql } from "postgres";
import { notify } from "./core";

/** Keep approval evidence and its guest identities even after bearer expiry. */
async function prune(sql: Sql) {
  await sql.begin(async (tx) => {
    await tx`delete from sessions where expires_at <= now()`;
    await tx`delete from public_limits where expires_at <= now()`;
    await tx`delete from local_resets where expires_at <= now()`;
    await tx`delete from invitations where expires_at <= now()`;
    await tx`delete from guest_access_tokens g
      where least(g.expires_at, g.revoked_at) < now() - interval '30 days'
      and not exists (
        select 1 from approvals a where a.business_id=g.business_id
        and a.request_id=g.request_id and a.token_id=g.id
      )`;
    await tx`delete from email_outbox where created_at < now() - interval '7 days'`;
  });
}

/** The claim and both channels commit together. This also makes overlapping
 * scheduler runs safe, even when an assignment or deadline has changed. */
export async function maintain(sql: Sql, origin: string) {
  const base = new URL(origin).origin;
  await prune(sql);
  return sql.begin(async (tx) => {
    const eligible = await tx`
      with claimed as (
        insert into deadline_reminders (business_id,request_id,user_id,due_date)
        select r.business_id,r.id,m.user_id,r.due_date
        from requests r
        join businesses b on b.id=r.business_id
        join members m on m.business_id=r.business_id
        join profiles p on p.id=m.user_id
        where (b.status='active' or (b.status='trial' and b.trial_ends_at>now()))
          and not p.disabled and not p.platform_admin
          and r.status not in ('ready','delivery','completed','cancelled')
          and r.due_date between (now() at time zone 'Asia/Colombo')::date
            and (now() at time zone 'Asia/Colombo')::date + 1
          and (m.role='owner' or (m.role='designer' and r.designer_id=m.user_id)
            or (m.role='production' and r.status in ('approved','production')))
        order by r.business_id,r.id,m.user_id
        on conflict do nothing
        returning *
      )
      select c.business_id,c.request_id,c.user_id,c.due_date::text as deadline,
        p.email,r.reference
      from claimed c join profiles p on p.id=c.user_id
      join requests r on r.business_id=c.business_id and r.id=c.request_id`;
    for (const row of eligible) {
      await notify(tx, {
        businessId: row.business_id,
        requestId: row.request_id,
        userId: row.user_id,
        email: row.email,
        title: "Upcoming deadline",
        body: row.reference + " is due on " + row.deadline + ".",
        href: base + "/app/requests/" + row.request_id,
      });
    }
    return eligible.length;
  });
}
