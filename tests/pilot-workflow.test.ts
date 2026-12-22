import test from "node:test";
import type { State, Context, Member, Profile } from "../src/pilot/types";
import { initialState } from "../src/pilot/store";
import type { RequestDetail } from "../src/lib/workflow";
import { randomUUID } from "node:crypto";
import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { workflow } from "../src/pilot/workflow";
import { finance } from "../src/pilot/finance";
import { manage } from "../src/pilot/manage";
import { APPROVAL_STATEMENT } from "../src/lib/workflow";
function form(obj: Record<string, string | number | File>) {
  const f = new FormData();
  for (const [k, v] of Object.entries(obj))
    f.set(k, v instanceof File ? v : String(v));
  return f;
}
test("Pilot enforces one-time guest links, current proofs, exact production files and revocation", async () => {
  process.env.APP_SECRET = randomUUID();
  const created_at = new Date().toISOString();
  const state: State = initialState();
  const guest: Context = {
    user: null,
    businessId: null,
    role: null,
    ip: "127.0.0.1",
    origin: "http://localhost",
  };
  function actor(
    name: string,
    role: Member["role"],
    businessId: string | null = null,
  ): Context & { user: Profile } {
    const user = {
      created_at,
      name,
      id: randomUUID(),
      platform_admin: false,
      phone: "",
      disabled: false,
      email: name + "@example.test",
      password: "hidden",
      recovery: "hidden",
    };
    state.profiles.push(user);
    if (businessId)
      state.members.push({
        created_at,
        business_id: businessId,
        user_id: user.id,
        role,
      });
    return { ...guest, user, businessId, role };
  }
  const owner = actor("owner", "owner");
  const { switchTo: bid } = (await manage(
    state,
    owner,
    "create",
    form({
      name: "Pilot Proof",
      slug: "pilot-proof",
      email: owner.user.email,
      color: "#222222",
      services: '["Labels"]',
    }),
  )) as { switchTo: string };
  owner.businessId = bid;
  const designer = actor("designer", "designer", bid),
    operator = actor("operator", "production", bid),
    outsider = actor("other", "owner", randomUUID());
  const specs = {
    kind: "design",
    quantity: 100,
    unit: "mm",
    fulfilment: "collection",
  };
  const submission = {
    business_id: bid,
    name: "guest",
    email: "guest@example.test",
    title: "Labels",
    mobile: "0712345678",
    category: "Labels",
    brief: "Design my labels.",
    specs: JSON.stringify(specs),
  };
  await assert.rejects(
    workflow(state, owner, "submit", form({ ...submission, staff: "true" })),
  );
  await assert.rejects(workflow(state, owner, "submit", form(submission)));
  const { id, token } = (await workflow(
    state,
    guest,
    "submit",
    form(submission),
  )) as { token: string; id: string };
  const job = state.jobs[0];
  const claim = (ctx: Context) =>
    workflow(state, ctx, "redeem", form({ token })) as Promise<{
      id: string;
      secret: string;
      expires: string;
    }>;
  await assert.rejects(workflow(state, guest, "detail", form({ token })));
  await assert.rejects(workflow(state, guest, "detail", form({ token: id })));
  await assert.rejects(claim(owner));
  await assert.rejects(claim(designer));
  const originalExpiry = job.expires;
  job.expires = new Date(0).toISOString();
  await assert.rejects(claim(guest));
  job.expires = originalExpiry;
  const issued = await claim(guest);
  assert.equal(issued.id, id);
  assert.equal(issued.expires, originalExpiry);
  assert.equal(job.guestHash, null);
  assert.notEqual(issued.secret, token);
  assert.ok(!JSON.stringify(state).includes(issued.secret));
  await assert.rejects(claim(guest));
  await assert.rejects(workflow(state, guest, "detail", form({ token: id })));
  await assert.rejects(
    workflow(
      state,
      { ...guest, guestSession: token },
      "detail",
      form({ token: id }),
    ),
  );
  guest.guestSession = issued.secret;
  await assert.rejects(
    workflow(
      state,
      { ...owner, guestSession: issued.secret },
      "detail",
      form({ token: id }),
    ),
  );
  await assert.rejects(workflow(state, guest, "detail", form({ token })));
  assert.deepEqual(
    await finance(
      state,
      guest,
      "documents",
      form({ request_id: id, token: id }),
    ),
    [],
  );
  await assert.rejects(
    finance(
      state,
      { ...guest, guestSession: undefined },
      "documents",
      form({ request_id: id, token: id }),
    ),
  );
  // Even a previously linked profile placing a new order gets no history.
  const legacy = actor("guest", "owner");
  legacy.role = "customer";
  const second = (await workflow(
    state,
    legacy,
    "submit",
    form(submission),
  )) as { id: string; token: string };
  assert.notEqual(second.token, token);
  assert.notEqual(state.jobs[0].request.customer_id, job.request.customer_id);
  assert.ok(state.customers.every((c) => c.user_id === null));
  await assert.rejects(workflow(state, legacy, "detail", form({ id })));
  await assert.rejects(
    workflow(state, guest, "detail", form({ token: second.id })),
  );
  const secondSession = (await workflow(
    state,
    guest,
    "redeem",
    form({ token: second.token }),
  )) as { secret: string };
  await assert.rejects(
    workflow(
      state,
      { ...guest, guestSession: secondSession.secret },
      "detail",
      form({ token: id }),
    ),
  );
  await assert.rejects(
    finance(
      state,
      guest,
      "documents",
      form({ request_id: second.id, token: id }),
    ),
  );

  function run(
    who: Context,
    action: string,
    args: Record<string, string | File> = {},
  ) {
    return workflow(
      state,
      who,
      action,
      form({
        revision: job.request.revision,
        ...(who === guest ? { token: id } : { id }),
        ...args,
      }),
    );
  }
  await assert.rejects(run(outsider, "detail"));
  await assert.rejects(run(operator, "detail"));
  await assert.rejects(run(owner, "transition", { status: "production" }));
  await run(owner, "assign", { designer_id: designer.user.id });
  const file = new File([await readFile("fixtures/tide-1.jpg")], "coffee.jpg", {
    type: "image/jpeg",
  });
  await run(designer, "artwork", { file });
  const v1 = job.versions[0];
  const response = await run(guest, "detail");
  assert.doesNotMatch(
    JSON.stringify(response),
    /guestPin|guestHash|guestSessionHash|password|recovery/,
  );
  assert.ok(!JSON.stringify(state).includes(token));
  assert.equal(job.guestPin, undefined);
  await run(guest, "revise", { version_id: v1.id, message: "Fix spelling" });
  await run(designer, "artwork", { file });
  const v2 = job.versions[0],
    approval = {
      version_id: v2.id,
      statement: APPROVAL_STATEMENT,
    };
  await assert.rejects(run(owner, "approve", { ...approval, token }));
  await assert.rejects(
    run(guest, "approve", { ...approval, version_id: v1.id }),
  );
  await assert.rejects(run(guest, "approve", { ...approval, statement: "" }));
  await run(guest, "approve", approval);
  assert.equal(job.approvals[0].via, "link");
  await assert.rejects(run(guest, "approve", approval));
  await run(owner, "specs", {
    specs: JSON.stringify({ ...specs, quantity: 55 }),
  });
  await assert.rejects(run(operator, "detail"));
  await run(designer, "artwork", { file });
  await run(guest, "approve", { ...approval, version_id: job.versions[0].id });
  const pdf = (await run(guest, "approval-pdf", {
    approval_id: job.approvals[0].id,
  })) as Response;
  assert.equal(
    Buffer.from(await pdf.arrayBuffer())
      .subarray(0, 4)
      .toString(),
    "%PDF",
  );
  const detail = (await run(operator, "detail")) as RequestDetail;
  assert.equal(detail.versions.length, 1);
  assert.equal(detail.versions[0].file.id, job.approvals[0].file_id);
  for (const status of ["production", "ready", "completed"])
    await run(operator, "transition", { status });
  assert.equal(job.request.status, "completed");
  assert.equal(job.versions.length, 3);
  const expiry = job.expires;
  job.expires = new Date(0).toISOString();
  await assert.rejects(run(guest, "detail"));
  job.expires = expiry;
  await run(owner, "revoke");
  assert.equal(job.guestSessionHash, null);
  await assert.rejects(claim(guest));
  await assert.rejects(run(guest, "detail"));
});
