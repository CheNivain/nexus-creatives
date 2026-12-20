import { randomUUID } from "node:crypto";
import { z } from "zod";
import { email, staffRoles, type TeamData } from "@/lib/manage";
import { fail, hash, token } from "@/server/core";
import type { State, Context } from "./types";
import { requireActive, now, audit } from "./helpers";

export function team(s: State, bid: string): TeamData {
  const members = s.members
    .filter((m) => m.business_id === bid)
    .map((m) => {
      const profile = s.profiles.find((p) => p.id === m.user_id);
      if (!profile) fail("Team profile unavailable.", 409);
      return {
        id: profile.id,
        name: profile.name,
        email: profile.email,
        role: m.role,
        created_at: m.created_at,
      };
    });
  const invitations = s.invitations
    .filter((i) => i.business_id === bid && i.expires_at > now())
    .map(({ id, email, role, expires_at }) => ({
      id,
      email,
      role,
      expires_at,
    }));
  return { members, invitations };
}

function seats(s: State, bid: string, reserve: boolean) {
  const business = s.businesses.find((b) => b.id === bid);
  const plan = s.plans.find((p) => p.id === business?.plan_id);
  const used = s.members.filter((m) => m.business_id === bid).length;
  const pending = reserve
    ? s.invitations.filter((i) => i.business_id === bid && i.expires_at > now())
        .length
    : 0;
  if (!plan || used + pending >= plan.staff_limit)
    fail("No staff seats available on this plan.", 409);
}

export function accept(s: State, ctx: Context, form: FormData) {
  const user = ctx.user;
  if (!user || user.disabled || user.platform_admin)
    fail("Sign in with the invited email.", 403);
  const digest = hash(z.string().min(32).max(256).parse(form.get("token")));
  const invitation = s.invitations.find(
    (i) =>
      i.token_hash === digest && i.email === user.email && i.expires_at > now(),
  );
  if (!invitation)
    fail("This invitation has expired or belongs to another email.", 403);
  const bid = invitation.business_id;
  requireActive(s, bid);
  if (s.members.some((m) => m.user_id === user.id && m.business_id === bid))
    fail("You already belong to this workspace.", 409);
  seats(s, bid, false);
  s.invitations = s.invitations.filter((i) => i.id !== invitation.id);
  s.members.push({
    business_id: bid,
    user_id: user.id,
    role: invitation.role,
    created_at: now(),
  });
  audit(s, ctx, "team.joined", { role: invitation.role }, bid);
  return { switchTo: bid };
}

export function changeTeam(
  s: State,
  ctx: Context,
  bid: string,
  action: string,
  form: FormData,
) {
  const input = Object.fromEntries(form);
  if (action === "invite") {
    const invite = z.object({ email, role: z.enum(staffRoles) }).parse(input);
    const recipient = s.profiles.find((p) => p.email === invite.email);
    if (recipient?.platform_admin || recipient?.disabled)
      fail("This email cannot join a workspace.", 409);
    if (
      recipient &&
      s.members.some((m) => m.business_id === bid && m.user_id === recipient.id)
    )
      fail("This person is already a team member.", 409);
    s.invitations = s.invitations.filter((i) => i.expires_at > now());
    if (
      s.invitations.some(
        (i) => i.business_id === bid && i.email === invite.email,
      )
    )
      fail("This email has a pending invitation.", 409);
    seats(s, bid, true);
    const secret = token(),
      id = randomUUID();
    s.invitations.unshift({
      ...invite,
      id,
      business_id: bid,
      token_hash: hash(secret),
      expires_at: new Date(Date.now() + 3 * 86400000).toISOString(),
      created_at: now(),
    });
    audit(s, ctx, "team.invited", { id, role: invite.role }, bid);
    // The creator can share the bearer only at creation. Never persist the original.
    return { link: ctx.origin + "/invite?token=" + encodeURIComponent(secret) };
  }
  if (action === "revoke") {
    const id = z.uuid().parse(input.id);
    const index = s.invitations.findIndex(
      (i) => i.id === id && i.business_id === bid,
    );
    if (index < 0) fail("Invitation no longer available.", 409);
    s.invitations.splice(index, 1);
    audit(s, ctx, "team.revoked", { id }, bid);
    return { ok: true };
  }
  const { id, role } = z
    .object({ id: z.uuid(), role: z.enum([...staffRoles, "remove"]) })
    .parse(input);
  if (id === ctx.user?.id) fail("You cannot change your own access.", 403);
  const member = s.members.find(
    (m) => m.business_id === bid && m.user_id === id,
  );
  if (!member) fail("Member not found.", 404);
  if (
    role !== "designer" &&
    s.jobs.some(
      ({ request: r }) =>
        r.business_id === bid &&
        r.designer_id === id &&
        ![
          "completed",
          "cancelled",
          "approved",
          "production",
          "ready",
          "delivery",
        ].includes(r.status),
    )
  )
    fail("Reassign this designer’s open jobs before changing access.", 409);
  const before = member.role;
  if (role === "remove") s.members = s.members.filter((m) => m !== member);
  else member.role = role;
  audit(s, ctx, "team.changed", { id, before, role }, bid);
  return { ok: true };
}
