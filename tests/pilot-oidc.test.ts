import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import {
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  jwtVerify,
  SignJWT,
} from "jose";
import {
  begin,
  exchange,
  flowCookie,
  openFlow,
  providers,
} from "../src/pilot/oidc";

test("Staff sign-in verifies signed Cloudflare, Google and Apple identities and preserves only an invitation", async (t) => {
  const client = await generateKeyPair("ES256", { extractable: true });
  const issuer = await generateKeyPair("RS256");
  const jwk = await exportJWK(issuer.publicKey);
  const before = { ...process.env };
  t.after(() => {
    process.env = before;
  });
  const app = "https://test.example.org";
  const accessId = "a".repeat(64);
  const cf =
    "https://nexus-creatives-61to.cloudflareaccess.com/cdn-cgi/access/sso/oidc/" +
    accessId;
  Object.assign(process.env, {
    CLOUDFLARE_ACCESS_ISSUER: "https://wrong.example.test",
    CLOUDFLARE_ACCESS_CLIENT_ID: accessId,
    CLOUDFLARE_ACCESS_CLIENT_SECRET: "cf-secret",
    NEXT_PUBLIC_PILOT: "1",
    APP_URL: app,
    APP_SECRET: randomBytes(32).toString("hex"),
    GOOGLE_CLIENT_ID: "google-app",
    GOOGLE_CLIENT_SECRET: "test-client-secret",
    APPLE_CLIENT_ID: "apple-app",
    APPLE_TEAM_ID: "team",
    APPLE_KEY_ID: "apple-key",
    APPLE_PRIVATE_KEY: (await exportPKCS8(client.privateKey)).replaceAll(
      "\n",
      "\\n",
    ),
  });
  assert.deepEqual(providers(), ["google", "apple"]);
  delete process.env.APPLE_KEY_ID;
  assert.deepEqual(providers(), ["google"]);
  process.env.APPLE_KEY_ID = "apple-key";
  process.env.CLOUDFLARE_ACCESS_ISSUER = cf;
  assert.deepEqual(providers(), ["email", "google", "apple"]);
  const invite = "/invite?token=" + randomBytes(32).toString("base64url");
  const badNext = await begin("google", "//other.example.org");
  assert.equal((await openFlow("google", badNext.cookie)).next, "");
  const apple = "https://appleid.apple.com";
  const google = "https://accounts.google.com";
  let idToken = "";
  let calls = 0;
  let body = new URLSearchParams();
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo | URL, init: RequestInit) => {
      const uri = String(input);
      if (
        uri === "https://www.googleapis.com/oauth2/v3/certs" ||
        uri === apple + "/auth/keys" ||
        uri === cf + "/jwks"
      )
        return Response.json({ keys: [jwk] });
      assert.ok(
        [
          "https://oauth2.googleapis.com/token",
          apple + "/auth/token",
          cf + "/token",
        ].includes(uri),
      );
      assert.equal(init.redirect, "error");
      if (uri === cf + "/token") {
        const auth = new Headers(init.headers).get("Authorization");
        assert.equal(
          auth,
          "Basic " + Buffer.from(accessId + ":cf-secret").toString("base64"),
        );
      }
      calls++;
      body = init.body as URLSearchParams;
      return Response.json({ id_token: idToken });
    },
  );
  for (const provider of ["google", "apple", "email"] as const) {
    const { cookie, url } = await begin(provider, invite);
    const flow = await openFlow(provider, cookie);
    const callback = app + "/identity/" + provider + "/callback";
    assert.equal(flow.next, invite);
    assert.equal(
      flowCookie(provider).sameSite,
      provider === "apple" ? "none" : "lax",
    );
    assert.equal(url.searchParams.get("redirect_uri"), callback);
    assert.equal(url.searchParams.get("nonce"), flow.nonce);
    assert.equal(url.searchParams.get("state"), flow.state);
    assert.ok(!url.href.includes(invite.slice(-43)));
    await assert.rejects(
      openFlow(provider === "google" ? "apple" : "google", cookie),
    );
    await assert.rejects(openFlow(provider, cookie.slice(0, -5)));
    const fields = new URLSearchParams({
      state: flow.state,
      code: "example-code",
    });
    const count = calls;
    await assert.rejects(
      exchange(flow, new URLSearchParams({ state: "bad", code: "wrong" })),
    );
    assert.equal(calls, count);
    const sign = (extra: Record<string, unknown>) =>
      new SignJWT({
        nonce: flow.nonce,
        email: "MAYA@example.test",
        email_verified: provider === "google" ? true : "true",
        sub: "provider-id",
        iss: provider === "email" ? cf : provider === "google" ? google : apple,
        aud: provider === "email" ? [accessId] : provider + "-app",
        ...extra,
      })
        .setProtectedHeader({ alg: "RS256" })
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(issuer.privateKey);
    idToken = await sign({});
    const result = await exchange(flow, fields);
    assert.equal(body.get("redirect_uri"), callback);
    assert.equal(result.email, "maya@example.test");
    assert.equal(result.provider, provider);
    assert.equal(result.subject, "provider-id");
    assert.equal(result.next, invite);
    if (provider !== "apple") {
      assert.equal(
        url.searchParams.get("code_challenge"),
        createHash("sha256")
          .update(body.get("code_verifier")!)
          .digest("base64url"),
      );
    } else {
      assert.equal(url.searchParams.get("response_mode"), "form_post");
      const jwt = await jwtVerify(
        body.get("client_secret")!,
        client.publicKey,
        { issuer: "team", audience: apple, subject: "apple-app" },
      );
      assert.equal(jwt.protectedHeader.kid, "apple-key");
    }
    idToken = await sign({ nonce: undefined, email_verified: undefined });
    if (provider === "email") {
      assert.equal(url.origin + url.pathname, cf + "/authorization");
      assert.equal(url.searchParams.get("scope"), "openid email");
      assert.equal((await exchange(flow, fields)).provider, "email");
    } else await assert.rejects(exchange(flow, fields));
    for (const invalid of [
      { email_verified: false },
      { nonce: "wrong" },
      { aud: "another app" },
      { iss: "https://unrelated.example.org" },
    ]) {
      idToken = await sign(invalid);
      await assert.rejects(exchange(flow, fields));
    }
  }
});
