import { cookies } from "next/headers";
import { createHash, randomUUID } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { z } from "zod";
import { fail, hash, secret, token } from "@/server/core";
import { matches, passwordHash } from "@/server/password";
import { loadState, pilot } from "./store";
import { audit, now } from "./helpers";
import type { Profile, State } from "./types";

const proofCookie = "__Host-nc-enrol";
const invite = /^\/invite\?token=[A-Za-z0-9_-]{43}$/;
const credential = z.object({
  provider: z.enum(["email", "google", "apple"]),
  subject: z.string().min(1).max(255),
  email: z.email().max(254).toLowerCase(),
  name: z.string().max(80),
  next: z.union([z.literal(""), z.string().regex(invite)]),
  legacy: z.boolean().default(false),
});
type Credential = z.output<typeof credential>;
const handoffKey = () =>
  createHash("sha256")
    .update("enrol-v1/" + secret())
    .digest();

export function identityMatch(s: State, proof: Credential) {
  const { provider, subject, email, next } = proof;
  if (next) {
    const digest = hash(next.slice("/invite?token=".length));
    if (
      !s.invitations.some(
        (i) =>
          i.email === email && i.token_hash === digest && i.expires_at > now(),
      )
    )
      return { error: "invitation" } as const;
  }
  const known = s.profiles.find(
    (p) => p.identity?.provider === provider && p.identity.subject === subject,
  );
  const sameEmail = s.profiles.find((p) => p.email === email);
  if (known && known === sameEmail && !known.disabled)
    return { known } as const;
  if (
    known ||
    sameEmail?.disabled ||
    sameEmail?.identity ||
    (sameEmail && provider !== "email")
  )
    return { error: "provider" } as const;
  return { legacy: sameEmail } as const;
}

export function makeSession(
  s: State,
  user: Profile,
  previous: string,
  verified: boolean,
) {
  const raw = token();
  s.sessions = s.sessions.filter(
    (r) => r.hash !== hash(previous) && r.expires > now(),
  );
  s.sessions.push({
    user_id: user.id,
    hash: hash(raw),
    expires: new Date(Date.now() + 43200000).toISOString(),
    verified,
  });
  return raw;
}

export async function setSession(value: string, secure: boolean) {
  const jar = await cookies();
  jar.set("nc-session", value, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: 43200,
  });
  jar.delete("nc-workspace");
  if (secure)
    jar.set(proofCookie, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
      maxAge: 0,
    });
}

export async function finishIdentity(input: z.input<typeof credential>) {
  if (!pilot) fail("Sign-in unavailable.", 403);
  const proof = credential.parse(input);
  const { state, commit } = await loadState();
  const result = identityMatch(state, proof);
  const jar = await cookies();
  if (result.error)
    return (
      "/login?error=" +
      result.error +
      (proof.next ? "&next=" + encodeURIComponent(proof.next) : "")
    );
  if (result.known) {
    const account = result.known;
    const raw = makeSession(
      state,
      account,
      jar.get("nc-session")?.value ?? "",
      true,
    );
    audit(
      state,
      {
        user: account,
        origin: process.env.APP_URL!,
        ip: "verified",
        businessId: null,
        role: null,
      },
      "auth.login",
      { method: proof.provider },
      null,
    );
    await commit();
    await setSession(raw, true);
    return proof.next || "/app";
  }
  // First use requires a name and explicit account creation. A pre-existing
  // password account must also prove its original credential before binding.
  const signed = await new EncryptJWT({ ...proof, legacy: !!result.legacy })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience("nexus-enrol")
    .setIssuedAt()
    .setExpirationTime("10m")
    .encrypt(handoffKey());
  jar.set(proofCookie, signed, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return "/register?verified=1";
}

async function readProof() {
  const raw = (await cookies()).get(proofCookie)?.value;
  if (!raw) return;
  try {
    const { payload } = await jwtDecrypt(raw, handoffKey(), {
      audience: "nexus-enrol",
      maxTokenAge: "10m",
      keyManagementAlgorithms: ["dir"],
      contentEncryptionAlgorithms: ["A256GCM"],
    });
    return credential.parse(payload);
  } catch {
    return;
  }
}
export async function pendingIdentity() {
  const proof = await readProof();
  if (!proof) return;
  const { email, provider, name, next, legacy } = proof;
  return {
    email,
    provider,
    name: name === "Studio member" ? "" : name,
    next,
    legacy,
  };
}

export async function enrol(s: State, form: FormData) {
  const proof = await readProof();
  if (!proof || proof.email !== form.get("email") || form.has("customer"))
    fail("Verify your email before creating a staff account.", 403);
  return createVerified(s, proof, form);
}

export async function createVerified(
  s: State,
  proof: Credential,
  form: FormData,
) {
  const { provider, subject, email, next } = proof;
  const result = identityMatch(s, proof);
  if (result.error || result.known || proof.legacy !== !!result.legacy)
    fail("Please reopen your invitation or sign in again.", 409);
  const password =
    provider === "email"
      ? z.string().min(10).max(128).parse(form.get("password"))
      : null;
  const identity = { provider, subject };
  const verified_at = now();
  let p = result.legacy;
  if (p) {
    if (!password || !(await matches(password, p.password)))
      fail("Sign in with your existing password to verify this account.", 403);
    p.identity = identity;
    p.verified_at = verified_at;
    s.sessions = s.sessions.filter((r) => r.user_id !== p!.id);
  } else {
    p = {
      id: randomUUID(),
      name: z.string().trim().min(2).max(80).parse(form.get("name")),
      email,
      phone: "",
      identity,
      verified_at,
      created_at: verified_at,
      platform_admin: false,
      disabled: false,
      password: password ? await passwordHash(password) : "",
      recovery: "",
    };
    s.profiles.push(p);
  }
  const recovery = password ? token() : undefined;
  if (recovery) p.recovery = hash(recovery);
  return { p, recovery, redirect: next || "/app" };
}
