import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { manage } from "../src/pilot/manage";
import type { Context, State, Profile } from "../src/pilot/types";

function fields(input: Record<string, string>) {
  const data = new FormData();
  for (const [k, v] of Object.entries(input)) data.set(k, v);
  return data;
}

test("Pilot single-use staff links, workspace boundaries and disabled sessions", async () => {
  const created_at = new Date().toISOString();
  function profile(name: string, platform_admin = false): Profile {
    return {
      name,
      id: randomUUID(),
      email: name + "@example.test",
      platform_admin,
      disabled: false,
      phone: "",
      created_at,
      password: "private-hash",
      recovery: "private-recovery",
    };
  }
  const owner = profile("shop"),
    staff = profile("design"),
    other = profile("other"),
    admin = profile("admin", true);
  const state: State = {
    profiles: [owner, staff, other, admin],
    businesses: [],
    members: [],
    invitations: [],
    customers: [],
    jobs: [],
    files: [],
    config: { max_file_mb: 3, trial_days: 14, auto_approve: true },
    plans: [
      {
        id: "professional",
        name: "Professional",
        staff_limit: 2,
        request_limit: 100,
        storage_limit: 1000000000,
        price: 4990,
      },
    ],
    sessions: [],
    audit: [],
    notifications: [],
    finance: { documents: [], payments: [] },
  };
  const session = (
    user: Profile,
    businessId: string | null = null,
  ): Context => ({
    user,
    businessId,
    origin: "https://example.test",
    ip: "127.0.0.1",
    role: user.platform_admin ? "platform" : businessId ? "owner" : "customer",
  });
  const create = (user: Profile) =>
    manage(
      state,
      session(user),
      "create",
      fields({
        name: "Print Studio",
        slug: user.name + "-print",
        email: user.email,
        color: "#4412af",
        services: '["Labels"]',
      }),
    ) as Promise<{ switchTo: string }>;
  const first = await create(owner),
    second = await create(other);
  const business = session(owner, first.switchTo),
    external = session(other, second.switchTo);
  await assert.rejects(create(owner), /already taken/);
  const { link } = (await manage(
    state,
    business,
    "invite",
    fields({ email: staff.email, role: "designer" }),
  )) as { link: string };
  const token = new URL(link).searchParams.get("token")!;
  assert.ok(token.length >= 32);
  assert.ok(!JSON.stringify(state).includes(token));
  await assert.rejects(
    manage(
      state,
      business,
      "invite",
      fields({ email: other.email, role: "production" }),
    ),
    /seats/,
  );
  await assert.rejects(
    manage(state, external, "accept", fields({ token })),
    /expired/,
  );
  await assert.rejects(
    manage(state, external, "revoke", fields({ id: state.invitations[0].id })),
    /available/,
  );
  await manage(state, session(staff), "accept", fields({ token }));
  await assert.rejects(
    manage(state, session(staff), "accept", fields({ token })),
    /expired/,
  );
  await assert.rejects(
    manage(state, session(staff, first.switchTo), "team", fields({})),
  );
  await assert.rejects(
    manage(state, external, "member", fields({ id: staff.id, role: "remove" })),
    /not found/,
  );
  const team = await manage(state, business, "team", fields({}));
  assert.doesNotMatch(JSON.stringify(team), /private-/);
  await assert.rejects(
    manage(state, business, "platform", fields({})),
    /access/,
  );
  state.sessions.push({ hash: "test", user_id: staff.id, expires: created_at });
  await manage(
    state,
    session(admin),
    "account",
    fields({ id: staff.id, disabled: "true" }),
  );
  assert.equal(state.sessions.length, 0);
  await assert.rejects(
    manage(
      state,
      session(admin),
      "configure",
      fields({ trial_days: "14", auto_approve: "true", max_file_mb: "4" }),
    ),
    /3 MB/,
  );
  const platform = await manage(state, session(admin), "platform", fields({}));
  assert.doesNotMatch(JSON.stringify(platform), /private-/);
});
