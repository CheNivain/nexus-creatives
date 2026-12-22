import { StaffAccount } from "@/components/staff-account";
import { pendingIdentity } from "@/pilot/identity";
import { providers } from "@/pilot/oidc";
import { pilotPage } from "@/pilot/auth";
import { pilot } from "@/pilot/store";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { current } from "@/server/auth";
import { local, readMessage, db } from "@/server/core";
import { navigation } from "@/server/workspace";
import { Account } from "@/components/account";
import { Shell } from "@/components/workspace";
import { Requests } from "@/components/requests";
import { Brand } from "@/components/ui/brand";
import { Portal, NewRequest, RequestDetail, Track } from "@/components/proof";
import {
  AcceptInvite,
  BusinessForm,
  Team,
  Customers,
  Platform,
  Subscription,
} from "@/components/manage";
import { Finance, Analytics } from "@/components/finance";
export const dynamic = "force-dynamic";
async function Inbox() {
  const messages =
    await db`select * from email_outbox order by created_at desc limit 150`;
  return (
    <main className="simple-page stack">
      <Brand />
      <div className="row justify-between">
        <h1>Local test inbox</h1>
        <Link className="btn" href="/app">
          My workspace
        </Link>
      </div>
      <p className="muted">
        Development only. Messages from all demo accounts appear here.
      </p>
      {!messages.length && <div className="panel">No messages yet.</div>}
      {messages.map((row) => {
        const mail = readMessage(row.payload);
        return (
          <article className="panel stack" key={row.id}>
            <div className="row justify-between">
              <span className="muted">{mail.email}</span>
              <small>{new Date(row.created_at).toLocaleString("en-GB")}</small>
            </div>
            <h2>{mail.title}</h2>
            <p>{mail.body}</p>
            <a className="link" href={mail.href}>
              Open link
            </a>
          </article>
        );
      })}
    </main>
  );
}
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ path: string[] }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { path } = await params;
  const [top, key, id] = path;
  const query = await searchParams;
  if (pilot && ["register", "login", "forgot", "reset"].includes(top)) {
    const pending =
      top === "register" && query.verified === "1"
        ? await pendingIdentity()
        : undefined;
    if (query.verified === "1" && !pending) redirect("/login?error=expired");
    return (
      <StaffAccount
        mode={
          top === "login" ? "login" : top === "register" ? "register" : "reset"
        }
        providers={providers()}
        params={query}
        pending={pending}
      />
    );
  }
  if (top === "dev" && key === "inbox" && local) return <Inbox />;
  if (
    top === "register" ||
    top === "login" ||
    top === "forgot" ||
    top === "reset"
  )
    return (
      <Account
        mode={pilot && top === "forgot" ? "reset" : top}
        local={local}
        params={query}
      />
    );
  if (top === "p" && key)
    return id === "new" ? (
      <NewRequest slug={key} preview={pilot && !!(await pilotPage())} />
    ) : (
      <Portal slug={key} />
    );
  if (top === "track" && key) return <Track token={key} />;
  if (!["app", "invite", "onboarding"].includes(top)) notFound();
  const hosted = pilot ? await pilotPage() : null;
  const session = pilot ? hosted?.session : await current();
  if (pilot && top === "invite" && (!session || !hosted?.verified))
    redirect(
      "/login?next=" +
        encodeURIComponent(
          "/invite?token=" + encodeURIComponent(query.token || ""),
        ),
    );
  if (!session)
    redirect(
      top === "invite"
        ? "/login?next=" +
            encodeURIComponent(
              "/invite?token=" + encodeURIComponent(query.token || ""),
            )
        : "/login",
    );
  if (pilot && top === "app" && session.role === "customer")
    redirect("/onboarding");
  if (pilot && top === "onboarding" && !hosted?.verified)
    redirect("/login?verify=1");
  if (pilot && top === "app" && key === "new") redirect("/app/settings");
  if (top === "invite" || top === "onboarding")
    return (
      <main className="simple-page">
        <Brand />
        {top === "invite" ? (
          <AcceptInvite session={session} token={query.token} />
        ) : (
          <BusinessForm session={session} onboarding />
        )}
        <Link className="btn mt-4" href="/app">
          Back to workspace
        </Link>
      </main>
    );
  const { role, business } = session;
  const section =
    key === "platform" && role === "platform"
      ? id || "overview"
      : key ||
        {
          platform: "overview",
          production: "production",
          customer: "requests",
          designer: "",
          owner: "",
        }[role];
  const nav = hosted?.nav ?? (await navigation(session));
  function content() {
    if (!session) return;
    if (section === "profile" || section === "notifications") return null;
    if (role === "platform")
      return <Platform session={session} section={section} />;
    if (business && role === "owner") {
      if (section === "settings") return <BusinessForm session={session} />;
      if (section === "subscription") return <Subscription session={session} />;
      if (section === "team") return <Team session={session} />;
      if (section === "customers") return <Customers session={session} />;
      if (section === "new")
        return <NewRequest slug={business.slug} session={session} />;
      if (section === "analytics") return <Analytics session={session} />;
      if (
        section === "quotations" ||
        section === "invoices" ||
        section === "payments"
      )
        return <Finance section={section} session={session} />;
    }
    if (section === "requests" && id)
      return <RequestDetail session={session} id={id} />;
    if (
      ![
        "",
        "requests",
        "board",
        "approvals",
        "assigned",
        "revisions",
        "artwork",
        "production",
      ].includes(section)
    )
      notFound();
    return (
      <Requests
        key={section + (query.q || "")}
        session={session}
        section={section}
        q={query.q || ""}
      />
    );
  }
  return (
    <Shell nav={nav} local={local} session={session} section={section}>
      {content()}
    </Shell>
  );
}
