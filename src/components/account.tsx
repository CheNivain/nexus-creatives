"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Mail } from "lucide-react";
import { api } from "@/lib/api";
import { Brand } from "./ui/brand";
import { Button } from "./ui/button";
import { Theme } from "./utils";
const titles = {
  login: "Welcome back",
  register: "Create your account",
  forgot: "Forgot your password?",
  reset: "Set a new password",
};
const buttons = {
  login: "Sign in",
  register: "Create account",
  forgot: "Send reset link",
  reset: "Update password",
};
export function Account({
  mode,
  local,
  params,
}: {
  mode: keyof typeof titles;
  local: boolean;
  params: Record<string, string>;
}) {
  const pilot = process.env.NEXT_PUBLIC_PILOT === "1";
  const [code, setCode] = useState<{ value: string; next: string }>();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const next = params.next?.startsWith("/invite?token=") ? params.next : "";
  async function send(action: string, form: FormData | { email: string }) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        redirect?: string;
        message?: string;
        recovery?: string;
      }>("auth/" + action, form);
      if (result.recovery)
        setCode({
          value: result.recovery,
          next: next || result.redirect || "/app",
        });
      else if (result.redirect) location.assign(next || result.redirect);
      else setMessage(result.message || "");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="auth-frame">
      <div className="stack auth-box">
        <div className="row justify-between">
          <Brand />
          <Theme />
        </div>
        {code ? (
          <section className="panel stack">
            <h1>Save your recovery code</h1>
            <p>
              Keep this private. You’ll need it to reset your password. It’s
              shown only once.
            </p>
            <code className="rounded bg-[var(--soft)] p-3 break-all">
              {code.value}
            </code>
            <Button onClick={() => location.assign(code.next)}>
              I’ve saved it · Continue
            </Button>
          </section>
        ) : (
          <form
            method="post"
            className="panel stack"
            onSubmit={(e) => {
              e.preventDefault();
              send(mode, new FormData(e.currentTarget));
            }}
          >
            <h1>{titles[mode]}</h1>
            {message ? (
              <>
                <Mail />
                <p role="status">{message}</p>
              </>
            ) : (
              <>
                {mode === "register" && (
                  <label className="field">
                    Full name
                    <input
                      required
                      name="name"
                      autoComplete="name"
                      minLength={2}
                    />
                  </label>
                )}
                {(pilot || mode !== "reset") && (
                  <label className="field">
                    Email address
                    <input
                      required
                      type="email"
                      name="email"
                      autoComplete="email"
                    />
                  </label>
                )}
                {mode !== "forgot" && (
                  <label className="field">
                    Password
                    <input
                      required
                      name="password"
                      type="password"
                      placeholder="At least 10 characters"
                      minLength={10}
                      autoComplete={
                        mode === "login" ? "current-password" : "new-password"
                      }
                    />
                  </label>
                )}
                {mode === "register" && !next && (
                  <label className="row">
                    <input
                      type="checkbox"
                      defaultChecked={
                        params.customer === "true" || params.role === "customer"
                      }
                      value="true"
                      name="customer"
                    />
                    I’m a customer tracking my orders
                  </label>
                )}
                {mode === "login" && (
                  <Link href="/forgot" className="link">
                    Forgot password?
                  </Link>
                )}
                {mode === "reset" && pilot && (
                  <label className="field">
                    Recovery code
                    <input name="recovery" required autoComplete="off" />
                  </label>
                )}
                {mode === "reset" && (
                  <input
                    type="hidden"
                    name="token"
                    value={params.token || ""}
                  />
                )}
                {error && (
                  <p className="error" role="alert">
                    {error}
                  </p>
                )}
                <Button disabled={!ready || busy}>
                  {buttons[mode]}
                  <ArrowRight size={16} />
                </Button>
              </>
            )}
            <Link
              className="link text-center"
              href={
                (mode === "login" ? "/register" : "/login") +
                (next ? "?next=" + encodeURIComponent(next) : "")
              }
            >
              {mode === "login" ? "Create an account" : "Back to sign in"}
            </Link>
          </form>
        )}
        {local && mode === "login" && (
          <div className="stack">
            <div className="row justify-between">
              <span className="eyebrow">Local demo</span>
              <Link className="link" href="/dev/inbox">
                Test inbox
              </Link>
            </div>
            <div className="row">
              {["Owner", "Designer", "Production", "Customer", "Admin"].map(
                (role) => (
                  <Button
                    key={role}
                    disabled={!ready || busy}
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      send("demo", {
                        email:
                          role === "Admin"
                            ? "admin@nexus.test"
                            : role.toLowerCase() + "@colombo.test",
                      })
                    }
                  >
                    {role}
                  </Button>
                ),
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
