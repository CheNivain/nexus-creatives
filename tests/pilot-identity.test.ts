import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createVerified,
  identityMatch,
  makeSession,
} from "../src/pilot/identity";
import { initialState } from "../src/pilot/store";
import { hash, token } from "../src/server/core";
import { matches } from "../src/server/password";
const identity = {
  email: "art@example.test",
  name: "Studio Artist",
  subject: "verified-artist",
  provider: "email" as const,
  next: "",
  legacy: false,
};
function fields() {
  const f = new FormData();
  f.set("name", identity.name);
  f.set("password", "Artist's demo password");
  return f;
}
test("Verified identities bind to the provider subject, respect membership invitations and protect legacy accounts", async () => {
  const state = initialState();
  const invite = token();
  const next = "/invite?token=" + invite;
  state.invitations.push({
    id: "example",
    token_hash: hash(invite),
    role: "designer",
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 60000).toISOString(),
    business_id: "studio",
    email: identity.email,
  });
  assert.equal(
    identityMatch(state, { ...identity, next, email: "other@example.test" })
      .error,
    "invitation",
  );
  const { p, recovery, redirect } = await createVerified(
    state,
    { ...identity, next },
    fields(),
  );
  assert.equal(redirect, next);
  assert.equal(p.recovery, hash(recovery!));
  assert.equal(await matches("Artist's demo password", p.password), true);
  assert.equal(identityMatch(state, identity).known, p);
  assert.equal(
    identityMatch(state, { ...identity, provider: "google" }).error,
    "provider",
  );
  assert.equal(
    identityMatch(state, { ...identity, subject: "other" }).error,
    "provider",
  );
  await assert.rejects(createVerified(state, identity, fields()));
  assert.equal(state.members.length, 0);
  const key = makeSession(state, p, "", false);
  assert.equal(state.sessions[0].verified, false);
  makeSession(state, p, key, true);
  assert.equal(state.sessions.length, 1);
  assert.equal(state.sessions[0].verified, true);
  state.invitations.length = 0;
  assert.equal(identityMatch(state, { ...identity, next }).error, "invitation");
  delete p.identity;
  const bad = fields();
  bad.set("password", "incorrect password");
  await assert.rejects(
    createVerified(state, { ...identity, legacy: true }, bad),
  );
  await createVerified(state, { ...identity, legacy: true }, fields());
  assert.equal(state.sessions.length, 0);
  assert.equal(state.profiles.length, 1);
});
