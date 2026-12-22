"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  Copy,
  KeyRound,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { api } from "@/lib/api";
import { Brand } from "./ui/brand";
import { Theme } from "./utils";
import styles from "./staff-account.module.css";

type Provider = "email" | "google" | "apple";
type Props = {
  mode: "register" | "login" | "reset";
  providers: Provider[];
  params: Record<string, string>;
  pending?: {
    email: string;
    name: string;
    provider: Provider;
    next: string;
    legacy: boolean;
  };
};
type Result = { redirect: string; recovery?: string };
const invite = /^\/invite\?token=[A-Za-z0-9_-]{43}$/;
const messages = new Map([
  [
    "identity",
    "We couldn’t verify your sign-in. Try again with the same email address.",
  ],
  [
    "provider",
    "Use the sign-in method you originally chose for this email address.",
  ],
  [
    "invitation",
    "This email doesn’t match the invitation. Sign in with the exact address the shop invited.",
  ],
  ["expired", "Your verification expired. Please verify your email again."],
]);

function ProviderIcon({ provider }: { provider: Provider }) {
  if (provider === "email") return <Mail size={19} aria-hidden />;
  return (
    <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden>
      {provider === "google" ? (
        <>
          <path
            fill="#4285F4"
            d="M22.6 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.95a5 5 0 0 1-2.21 3.27v2.76h3.56c2.09-1.93 3.3-4.76 3.3-8.04Z"
          />
          <path
            fill="#34A853"
            d="M12 23c2.97 0 5.46-.98 7.28-2.67l-3.56-2.76c-.98.66-2.23 1.05-3.72 1.05-2.87 0-5.31-1.94-6.18-4.55H2.14v2.84A11 11 0 0 0 12 23Z"
          />
          <path
            fill="#FBBC05"
            d="M5.82 14.07a6.63 6.63 0 0 1 0-4.14V7.09H2.14a11 11 0 0 0 0 9.82l3.68-2.84Z"
          />
          <path
            fill="#EA4335"
            d="M12 5.38c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.57 10.57 0 0 0 12 1 11 11 0 0 0 2.14 7.09l3.68 2.84C6.69 7.32 9.13 5.38 12 5.38Z"
          />
        </>
      ) : (
        <path
          fill="currentColor"
          d="M16.9.6c.2 1.4-.4 2.9-1.2 3.9-.9 1.1-2.3 1.9-3.7 1.8-.2-1.4.5-2.9 1.3-3.8C14.2 1.5 15.7.7 16.9.6Zm3.7 7.7c-3.6 2.2-3.1 7.5.8 9-.5 1.5-1.2 2.8-2.2 4.1-1 1.3-1.8 2.2-3.4 2.1-1.4 0-2.1-.9-3.9-.9s-2.6.9-4 .9c-1.4 0-2.4-1.2-3.3-2.5C.8 15.5.3 6.7 6.5 6.1c2-.2 3.7 1.1 5.1 1.1 1.3 0 3.4-1.5 5.5-1.1 1.3.1 2.6.9 3.5 2.2Z"
        />
      )}
    </svg>
  );
}

function Recovery({ value, redirect }: { value: string; redirect: string }) {
  const field = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState<"copied" | "manual">();
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("copied");
    } catch {
      field.current?.focus();
      field.current?.select();
      setStatus("manual");
    }
  }
  return (
    <>
      <div className={styles.label}>
        <ShieldCheck size={18} /> Account security
      </div>
      <h1 tabIndex={-1} ref={focusHeading}>
        Save your recovery code
      </h1>
      <p>
        This code appears only once. Save it in a password manager to reset your
        password later. Never share it.
      </p>
      <textarea
        aria-label="Recovery code"
        className={styles.code}
        ref={field}
        readOnly
        rows={2}
        value={value}
        onFocus={(e) => e.currentTarget.select()}
        spellCheck={false}
      />
      <button type="button" className="btn" onClick={copy}>
        {status === "copied" ? <Check size={18} /> : <Copy size={18} />} Copy
        recovery code
      </button>
      <div role="status" aria-live="polite" className={styles.status}>
        {status === "copied"
          ? "Recovery code copied to your clipboard."
          : status === "manual"
            ? "Clipboard access is blocked. Use Copy on the selected code or press Ctrl+C or ⌘C."
            : null}
      </div>
      <button
        type="button"
        className="btn primary"
        onClick={() => location.assign(redirect)}
      >
        I’ve saved it · Continue <ArrowRight size={16} />
      </button>
    </>
  );
}

function focusHeading(el: HTMLHeadingElement | null) {
  el?.focus();
}

export function StaffAccount({ mode, providers, params, pending }: Props) {
  const setup = mode === "register" ? pending : undefined;
  const raw = setup?.next ?? params.next;
  const next =
    typeof raw === "string" && invite.test(raw)
      ? "?next=" + encodeURIComponent(raw)
      : "";
  const register = mode === "register",
    reset = mode === "reset";
  const allowPassword = mode === "login" && !next && params.verify !== "1";
  const [password, setPassword] = useState(false);
  const form =
    !!setup || reset || (allowPassword && (password || !providers.length));
  const current = mode === "login" || setup?.legacy;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<Result>();
  const message = messages.get(params.error);
  const title = reset
    ? "Set a new password"
    : setup
      ? setup.legacy
        ? "Confirm your account"
        : "Finish your profile"
      : next
        ? "Join your team"
        : register
          ? "Create your shop account"
          : "Welcome back";
  const intro = reset
    ? "Enter the recovery code you saved when setting up your password."
    : setup?.legacy
      ? "Enter your current password to confirm this existing account."
      : setup
        ? next
          ? "Confirm your details to continue to the invitation."
          : "Confirm your details before setting up your shop."
        : next
          ? "Sign in and verify the exact email address your shop invited. You’ll join its existing workspace."
          : register
            ? "Verify your email before setting up your print shop."
            : params.verify === "1"
              ? "Verify your email to continue to your workspace."
              : "Sign in to your print shop workspace.";
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || (register && !setup)) return;
    setBusy(true);
    setError("");
    try {
      const result = await api<Result>(
        "auth/" + mode,
        new FormData(e.currentTarget),
      );
      if (result.recovery) setSaved(result);
      else location.assign(result.redirect);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
      setBusy(false);
    }
  }
  return (
    <main className={styles.page}>
      <div className={styles.layout}>
        <header>
          <Brand />
          <Theme />
        </header>
        <section className={styles.card}>
          {saved?.recovery ? (
            <Recovery value={saved.recovery} redirect={saved.redirect} />
          ) : (
            <>
              <div className={styles.heading}>
                <div className={styles.label}>
                  {setup ? <BadgeCheck size={18} /> : <ShieldCheck size={18} />}
                  {setup
                    ? "Email verified"
                    : next
                      ? "Staff invitation"
                      : "Shop access"}
                </div>
                <h1>{title}</h1>
                <p>{intro}</p>
              </div>
              {message && (
                <div role="alert" className={styles.error}>
                  {message}
                </div>
              )}
              {form ? (
                <form method="post" onSubmit={submit}>
                  <label className="field">
                    Email address
                    <input
                      name="email"
                      type="email"
                      required
                      readOnly={!!setup}
                      defaultValue={setup?.email}
                      autoComplete="username"
                      maxLength={254}
                    />
                  </label>
                  {setup && !setup.legacy && (
                    <label className="field">
                      Full name
                      <input
                        required
                        name="name"
                        minLength={2}
                        maxLength={80}
                        defaultValue={setup.name}
                        autoComplete="name"
                      />
                    </label>
                  )}
                  {reset && (
                    <label className="field">
                      Recovery code
                      <input
                        name="recovery"
                        required
                        autoComplete="off"
                        spellCheck={false}
                        autoCapitalize="none"
                      />
                    </label>
                  )}
                  {(!setup || setup.provider === "email") && (
                    <label className="field">
                      {current ? "Password" : "New password"}
                      <input
                        name="password"
                        type="password"
                        required
                        minLength={10}
                        maxLength={128}
                        placeholder={
                          current ? undefined : "At least 10 characters"
                        }
                        autoComplete={
                          current ? "current-password" : "new-password"
                        }
                      />
                    </label>
                  )}
                  {current && (
                    <Link href="/forgot" className="link">
                      Forgot password?
                    </Link>
                  )}
                  {error && (
                    <div role="alert" className={styles.error}>
                      {error}
                    </div>
                  )}
                  <button className="btn primary" disabled={busy} type="submit">
                    {busy
                      ? "Please wait…"
                      : reset
                        ? "Update password"
                        : setup
                          ? setup.legacy
                            ? "Confirm account"
                            : "Create account"
                          : "Sign in"}
                    <ArrowRight size={16} />
                  </button>
                  {allowPassword && providers.length > 0 && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        setPassword(false);
                        setError("");
                      }}
                    >
                      Other sign-in options
                    </button>
                  )}
                </form>
              ) : (
                <>
                  {providers.length ? (
                    <div className={styles.providers}>
                      {providers.map((provider) => (
                        <a
                          key={provider}
                          className={
                            provider === "email" ? "btn primary" : "btn"
                          }
                          href={"/identity/" + provider + next}
                          rel="noreferrer"
                        >
                          <ProviderIcon provider={provider} /> Continue with{" "}
                          {
                            {
                              email: "email",
                              google: "Google",
                              apple: "Apple",
                            }[provider]
                          }
                        </a>
                      ))}
                      {providers.includes("email") && (
                        <p className={styles.note}>
                          Cloudflare will send a one-time code to your email.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div role="status">
                      Email verification is unavailable. Please try again later.
                    </div>
                  )}
                  {allowPassword && (
                    <button
                      type="button"
                      className={styles.alternate}
                      onClick={() => setPassword(true)}
                    >
                      <KeyRound size={16} /> Sign in with a password
                    </button>
                  )}
                </>
              )}
              {!next && !setup && (
                <div className={styles.switcher}>
                  {mode === "login" ? (
                    <>
                      New to Nexus?{" "}
                      <Link className="link" href="/register">
                        Create a shop account
                      </Link>
                    </>
                  ) : (
                    <Link className="link" href="/login">
                      Back to sign in
                    </Link>
                  )}
                </div>
              )}
              {setup && (
                <Link
                  className={"link " + styles.switcher}
                  href={"/login" + next}
                >
                  Use a different email
                </Link>
              )}
            </>
          )}
        </section>
        {!saved && !next && !setup && !reset && (
          <p className={styles.customer}>
            Ordering prints? Use the shop’s public portal. Customers don’t need
            an account.
          </p>
        )}
        <footer>
          <Link href="/privacy" target="_blank" rel="noreferrer">
            Privacy policy
          </Link>
          <Link href="/terms" target="_blank" rel="noreferrer">
            Terms of use
          </Link>
        </footer>
      </div>
    </main>
  );
}
