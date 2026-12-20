import { z } from "zod";
import type { TransactionSql } from "postgres";
import {
  audit,
  db,
  fail,
  hash,
  notify,
  requireActive,
  token,
  type Context,
} from "./core";
import { email, staffRoles } from "@/lib/manage";

export async function team(businessId: string) {
  const [members, invitations] = await Promise.all([
    db`select p.id, p.name, p.email, m.role, m.created_at from members m
       join profiles p on p.id=m.user_id where m.business_id=${businessId} order by m.created_at`,
    db`select id, email, role, expires_at from invitations
       where business_id=${businessId} and expires_at>now() order by created_at desc`,
  ]);
  return { members, invitations };
}

// The workspace row is locked before counting. Each valid invitation reserves one seat.
async function checkSeats(
  sql: TransactionSql,
  businessId: string,
  reserve: boolean,
) {
  const [row] = await sql`
    select p.staff_limit,
      (select count(*) from members where business_id=b.id)::int as filled,
      (select count(*) from invitations where business_id=b.id and expires_at>now())::int as pending
    from businesses b join plans p on b.plan_id=p.id where b.id=${businessId}`;
  if (row.filled + (reserve ? row.pending : 0) >= row.staff_limit) {
    fail("No staff seats available on this plan.", 409);
  }
}

export async function accept(ctx: Context, form: FormData) {
  const user = ctx.user;
  if (!user || user.disabled || user.platform_admin)
    fail("Sign in with the invited email.", 403);
  const digest = hash(z.string().min(32).max(256).parse(form.get("token")));
  const [lookup] =
    await db`select business_id from invitations where token_hash=${digest}
    and email=${user.email} and expires_at>now()`;
  if (!lookup)
    fail("This invitation has expired or belongs to another email.", 403);
  const businessId = lookup.business_id;
  await requireActive(businessId);
  return db.begin(async (sql) => {
    await sql`select id from businesses where id=${businessId} for update`;
    // A cancelled, expired or previously accepted invitation is never reusable.
    const [invitation] =
      await sql`delete from invitations where business_id=${businessId}
      and token_hash=${digest} and email=${user.email} and expires_at>now() returning role`;
    if (!invitation) fail("This invitation is no longer available.", 409);
    await checkSeats(sql, businessId, false);
    const [added] = await sql`insert into members (business_id,user_id,role)
      values (${businessId}, ${user.id}, ${invitation.role}) on conflict do nothing returning user_id`;
    if (!added) fail("You already belong to this workspace.", 409);
    await audit(sql, ctx, "team.joined", { role: invitation.role }, businessId);
    return { switchTo: businessId };
  });
}

export async function changeTeam(
  sql: TransactionSql,
  ctx: Context,
  businessId: string,
  action: string,
  form: FormData,
) {
  if (action === "invite") {
    const invite = z
      .object({ email, role: z.enum(staffRoles) })
      .parse(Object.fromEntries(form));
    const [existing] =
      await sql`select 1 from members m join profiles p on p.id=m.user_id
      where m.business_id=${businessId} and p.email=${invite.email}`;
    if (existing) fail("This person is already a team member.", 409);
    const [pending] =
      await sql`select 1 from invitations where business_id=${businessId}
      and email=${invite.email} and expires_at>now()`;
    if (pending) fail("This email has a pending invitation.", 409);
    await sql`delete from invitations where business_id=${businessId} and expires_at<=now()`;
    await checkSeats(sql, businessId, true);
    const secret = token();
    const [row] =
      await sql`insert into invitations(business_id,email,role,token_hash,expires_at)
       values(${businessId}, ${invite.email}, ${invite.role}, ${hash(secret)}, now()+interval '3 days')
       returning id`;
    const [business] =
      await sql`select name from businesses where id=${businessId}`;
    await notify(sql, {
      businessId,
      email: invite.email,
      title: "Join your team on Nexus Creatives",
      body: `${business.name} invited you as ${invite.role}. Sign in with this email within 3 days to join.`,
      href: `${ctx.origin}/invite?token=${encodeURIComponent(secret)}`,
    });
    await audit(
      sql,
      ctx,
      "team.invited",
      { id: row.id, role: invite.role },
      businessId,
    );
  } else if (action === "revoke") {
    const id = z.uuid().parse(form.get("id"));
    const [row] =
      await sql`delete from invitations where business_id=${businessId} and id=${id} returning id`;
    if (!row) fail("Invitation no longer available.", 409);
    await audit(sql, ctx, "team.revoked", { id }, businessId);
  } else {
    const { id, role } = z
      .object({
        id: z.uuid(),
        role: z.enum([...staffRoles, "remove"]),
      })
      .parse(Object.fromEntries(form));
    if (id === ctx.user?.id) fail("You cannot change your own access.", 403);
    const [member] =
      await sql`select role from members where business_id=${businessId} and user_id=${id} for update`;
    if (!member) fail("Member not found.", 404);
    if (role !== "designer") {
      const [busy] =
        await sql`select 1 from requests where business_id=${businessId} and designer_id=${id}
        and status not in ('completed','cancelled','approved','production','ready','delivery') limit 1`;
      if (busy)
        fail("Reassign this designer’s open jobs before changing access.", 409);
    }
    if (role === "remove") {
      await sql`delete from members where business_id=${businessId} and user_id=${id}`;
    } else {
      await sql`update members set role=${role} where business_id=${businessId} and user_id=${id}`;
    }
    await audit(
      sql,
      ctx,
      "team.changed",
      { id, before: member.role, role },
      businessId,
    );
  }
  return { ok: true };
}
