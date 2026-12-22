import { createHash } from "node:crypto";
import {
  createRemoteJWKSet,
  EncryptJWT,
  importPKCS8,
  jwtDecrypt,
  jwtVerify,
  SignJWT,
} from "jose";
import { z } from "zod";
import { secret, token } from "@/server/core";

const apple = "https://appleid.apple.com";
const google = "https://accounts.google.com";
const keys = {
  google: createRemoteJWKSet(
    new URL("https://www.googleapis.com/oauth2/v3/certs"),
  ),
  apple: createRemoteJWKSet(new URL(apple + "/auth/keys")),
};
export type Provider = keyof typeof keys | "email";

const accessBase =
  "https://nexus-creatives-61to.cloudflareaccess.com/cdn-cgi/access/sso/oidc/";
function accessIssuer() {
  const id = process.env.CLOUDFLARE_ACCESS_CLIENT_ID;
  const issuer = process.env.CLOUDFLARE_ACCESS_ISSUER;
  if (id && /^[0-9a-f]{64}$/.test(id) && issuer === accessBase + id)
    return issuer;
}

let accessKeys:
  | { issuer: string; resolve: ReturnType<typeof createRemoteJWKSet> }
  | undefined;
function access() {
  const issuer = accessIssuer();
  if (!issuer) throw Error("Missing Access issuer.");
  if (accessKeys?.issuer !== issuer)
    accessKeys = {
      issuer,
      resolve: createRemoteJWKSet(new URL(issuer + "/jwks")),
    };
  return accessKeys;
}
export const flowSeconds = 600;

export function providers(): Provider[] {
  const enabled: Provider[] = [];
  if (
    process.env.NEXT_PUBLIC_PILOT !== "1" ||
    !process.env.APP_URL?.startsWith("https://") ||
    !process.env.APP_SECRET ||
    process.env.APP_SECRET.length < 32
  )
    return enabled;
  if (accessIssuer() && process.env.CLOUDFLARE_ACCESS_CLIENT_SECRET)
    enabled.push("email");
  if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
    enabled.push("google");
  if (
    process.env.APPLE_CLIENT_ID &&
    process.env.APPLE_TEAM_ID &&
    process.env.APPLE_KEY_ID &&
    process.env.APPLE_PRIVATE_KEY
  )
    enabled.push("apple");
  return enabled;
}

export function configured(value: string): value is Provider {
  return providers().some((p) => value === p);
}

function clientId(provider: Provider) {
  if (provider === "email") return process.env.CLOUDFLARE_ACCESS_CLIENT_ID!;
  return provider === "google"
    ? process.env.GOOGLE_CLIENT_ID!
    : process.env.APPLE_CLIENT_ID!;
}

function callback(provider: Provider) {
  return new URL("/identity/" + provider + "/callback", process.env.APP_URL)
    .href;
}

export function flowCookie(provider: Provider) {
  return {
    name: "__Host-nc-" + provider,
    path: "/",
    httpOnly: true,
    secure: true,
    // Apple returns a cross-site form POST. Google returns a top-level GET.
    sameSite: provider === "apple" ? ("none" as const) : ("lax" as const),
  };
}

function flowKey() {
  return createHash("sha256")
    .update("pilot-oidc-v1/" + secret())
    .digest();
}

const invitation = /^\/invite\?token=[A-Za-z0-9_-]{43}$/;
const login = z.object({
  provider: z.enum(["google", "apple", "email"]),
  next: z.union([z.literal(""), z.string().regex(invitation)]),
  state: z.string().length(43),
  nonce: z.string().length(43),
  verifier: z.string().length(43),
});

export async function begin(provider: Provider, next: string) {
  const flow = {
    provider,
    next: invitation.test(next) ? next : "",
    state: token(),
    nonce: token(),
    verifier: token(),
  };
  // Keep the raw invite and PKCE verifier out of the provider's URL.
  const cookie = await new EncryptJWT(flow)
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(callback(provider))
    .setIssuedAt()
    .setExpirationTime(flowSeconds + "s")
    .encrypt(flowKey());
  const url = new URL(
    provider === "email"
      ? access().issuer + "/authorization"
      : provider === "google"
        ? google + "/o/oauth2/v2/auth"
        : apple + "/auth/authorize",
  );
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId(provider),
    redirect_uri: callback(provider),
    state: flow.state,
    nonce: flow.nonce,
    ...(provider !== "apple"
      ? {
          scope:
            provider === "google" ? "openid email profile" : "openid email",
          code_challenge: createHash("sha256")
            .update(flow.verifier)
            .digest("base64url"),
          code_challenge_method: "S256",
          ...(provider === "google" ? { prompt: "select_account" } : {}),
        }
      : { scope: "email", response_mode: "form_post" }),
  }).toString();
  return { cookie, url };
}

export async function openFlow(provider: Provider, cookie: string) {
  const { payload } = await jwtDecrypt(cookie, flowKey(), {
    audience: callback(provider),
    keyManagementAlgorithms: ["dir"],
    contentEncryptionAlgorithms: ["A256GCM"],
    maxTokenAge: flowSeconds,
  });
  const flow = login.parse(payload);
  if (flow.provider !== provider) throw Error("Invalid provider.");
  return flow;
}

async function appleSecret() {
  const key = await importPKCS8(
    process.env.APPLE_PRIVATE_KEY!.replace(/\\n/g, "\n"),
    "ES256",
  );
  return new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: process.env.APPLE_KEY_ID! })
    .setIssuer(process.env.APPLE_TEAM_ID!)
    .setSubject(clientId("apple"))
    .setAudience(apple)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(key);
}

export async function exchange(
  flow: z.infer<typeof login>,
  params: URLSearchParams,
) {
  const { provider, next } = flow;
  if (
    params.has("error") ||
    params.getAll("state").length !== 1 ||
    params.get("state") !== flow.state ||
    params.getAll("code").length !== 1
  )
    throw Error("Invalid sign-in response.");
  const code = z.string().min(1).max(4096).parse(params.get("code"));
  const audience = clientId(provider);
  const body = new URLSearchParams({
    redirect_uri: callback(provider),
    code,
    grant_type: "authorization_code",
  });
  const headers = new Headers();
  if (provider !== "apple") body.set("code_verifier", flow.verifier);
  let endpoint, issuer, resolve;
  if (provider === "email") {
    ({ issuer, resolve } = access());
    endpoint = issuer + "/token";
    const auth = audience + ":" + process.env.CLOUDFLARE_ACCESS_CLIENT_SECRET!;
    headers.set(
      "Authorization",
      "Basic " + Buffer.from(auth).toString("base64"),
    );
  } else {
    const isGoogle = provider === "google";
    endpoint = isGoogle
      ? "https://oauth2.googleapis.com/token"
      : apple + "/auth/token";
    issuer = isGoogle ? [google, "accounts.google.com"] : apple;
    resolve = keys[provider];
    body.set("client_id", audience);
    body.set(
      "client_secret",
      isGoogle ? process.env.GOOGLE_CLIENT_SECRET! : await appleSecret(),
    );
  }
  const response = await fetch(endpoint, {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers,
    body,
  });
  if (!response.ok) throw Error("Sign-in was declined.");
  const { id_token } = z
    .object({ id_token: z.string() })
    .parse(await response.json());
  const { payload } = await jwtVerify(id_token, resolve, {
    algorithms: ["RS256"],
    issuer,
    audience,
    requiredClaims: ["sub", "exp", "iat", "email"],
    maxTokenAge: flowSeconds,
    clockTolerance: 10,
  });
  // This Access issuer permits only email OTP and may omit these claims.
  // Keep state and PKCE mandatory. Reject conflicting claims on every provider.
  const otp = provider === "email";
  if (
    (payload.nonce !== flow.nonce && !(otp && payload.nonce === undefined)) ||
    (Array.isArray(payload.aud) && payload.aud.length !== 1) ||
    (payload.azp !== undefined && payload.azp !== audience) ||
    !(
      payload.email_verified === true ||
      payload.email_verified === "true" ||
      (otp && payload.email_verified === undefined)
    )
  )
    throw Error("An email verified by the identity provider is required.");
  const email = z.email().max(254).toLowerCase().parse(payload.email);
  const subject = z.string().min(1).max(255).parse(payload.sub);
  const name =
    typeof payload.name === "string" ? payload.name.trim().slice(0, 80) : "";
  return {
    provider,
    subject,
    email,
    name: name.length > 1 ? name : "Studio member",
    next,
  };
}
