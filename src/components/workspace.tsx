"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  LayoutDashboard,
  PanelLeft,
  Waypoints,
  FileStack,
  Columns3,
  Images,
  ClipboardCheck,
  RotateCcw,
  Factory,
  Users,
  UsersRound,
  Files,
  ReceiptText,
  Wallet,
  ChartNoAxesCombined,
  Bell,
  Settings2,
  Boxes,
  User,
  HardDrive,
  ShieldCheck,
  LogOut,
  Link2,
  Mail,
  Search,
  Plus,
  Share2,
  ChevronRight,
  ChevronsUpDown,
  Menu,
  X,
  Store,
  CheckCheck,
  ContactRound,
} from "lucide-react";
import type { Session } from "@/lib/types";
import { api, toast } from "@/lib/api";
import { Theme } from "./utils";
import { Mark } from "./ui/brand";
import { PortalLink } from "./manage/portal-link";
import { Modal } from "./manage/shared";
import "./workspace.css";
const pilot = process.env.NEXT_PUBLIC_PILOT === "1";
type Notice = {
  id: string;
  title: string;
  body: string;
  created_at: string;
  href: string;
  read_at: string | null;
};
type Nav = {
  memberships: { id: string; name: string }[];
  notifications: Notice[];
};
const items = [
  ["", "Dashboard", LayoutDashboard],
  ["requests", "All requests", FileStack],
  ["assigned", "My assignments", ContactRound],
  ["board", "Kanban board", Columns3],
  ["artwork", "Artwork library", Images],
  ["approvals", "Pending approvals", ClipboardCheck],
  ["revisions", "Revision requests", RotateCcw],
  ["production", "Production queue", Factory],
  ["customers", "Customers", Users],
  ["team", "Team", UsersRound],
  ["quotations", "Quotations", Files],
  ["invoices", "Invoices", ReceiptText],
  ["payments", "Payments", Wallet],
  ["analytics", "Analytics", ChartNoAxesCombined],
  ["settings", "Settings", Settings2],
  ["subscription", "Subscription", Boxes],
] as const;
const platform = [
  ["overview", "Overview", LayoutDashboard],
  ["businesses", "Businesses", Store],
  ["plans", "Subscription plans", Boxes],
  ["users", "Users", UsersRound],
  ["storage", "Storage", HardDrive],
  ["analytics", "Analytics", ChartNoAxesCombined],
  ["audit", "Audit log", ShieldCheck],
  ["settings", "Configuration", Settings2],
] as const;
export function Shell({
  session,
  section,
  children,
  nav,
  local,
}: {
  session: Session;
  section: string;
  children?: ReactNode;
  nav: Nav;
  local: boolean;
}) {
  const { business, user, role } = session;
  const [compact, setCompact] = useState(false),
    [open, setOpen] = useState(false),
    [sharing, setSharing] = useState(false),
    [menu, setMenu] = useState(false);
  const [query, setQuery] = useState("");
  const router = useRouter();
  const isAdmin = role === "platform";
  const base = isAdmin ? "/app/platform/" : "/app/";
  const links = isAdmin
    ? platform
    : items.filter(([key]) =>
        role === "owner"
          ? key !== "assigned"
          : role === "designer"
            ? [
                "",
                "assigned",
                "board",
                "artwork",
                "approvals",
                "revisions",
              ].includes(key)
            : role === "customer"
              ? !pilot && ["requests", "artwork", "approvals"].includes(key)
              : ["production", "board", "artwork"].includes(key),
      );
  const title =
    links.find(([key]) => key === section)?.[1] ||
    (
      {
        profile: "My profile",
        notifications: "Notifications",
        new: "New request",
      } as Record<string, string>
    )[section] ||
    "Workspace";
  const initials = user.name
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2);
  async function act(path: string, data: Record<string, unknown> = {}) {
    try {
      const { redirect } = await api<{ redirect?: string }>(path, data);
      if (redirect) location.assign(redirect);
      else {
        toast("Saved");
        router.refresh();
      }
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }
  const unread = nav.notifications.filter((n) => !n.read_at).length;
  return (
    <div
      className={"shell" + (compact ? " compact" : "") + (open ? " open" : "")}
    >
      {open && (
        <button
          className="veil"
          aria-label="Close navigation"
          onClick={() => setOpen(false)}
        />
      )}
      <aside className="side">
        <div className="row side-head">
          <Link href="/app" className="brand">
            <Mark size={27} />
            <span>Nexus Creatives</span>
          </Link>
          <button
            className="btn ghost mobile"
            aria-label="Close"
            onClick={() => setOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <Link
          className="studio"
          href="/app/profile"
          title="Workspace and profile"
        >
          {business?.logo_url ? (
            <img alt="" src={business.logo_url} />
          ) : (
            <Waypoints size={22} />
          )}
          <div>
            <strong>
              {business?.name ||
                (isAdmin
                  ? "Platform admin"
                  : pilot
                    ? "Workspace"
                    : "My orders")}
            </strong>
            <small>{pilot && role === "customer" ? "Staff" : role}</small>
          </div>
          <ChevronsUpDown size={14} />
        </Link>
        <nav>
          {links.map(([key, label, Icon]) => (
            <div key={key}>
              {["customers", "quotations", "settings"].includes(key) && <hr />}
              <Link
                onClick={() => setOpen(false)}
                href={key ? base + key : "/app"}
                title={label}
                aria-current={section === key ? "page" : undefined}
              >
                <Icon size={17} />
                <span>{label}</span>
              </Link>
            </div>
          ))}
        </nav>
        <div className="side-end">
          {business && role === "owner" && (
            <Link
              href={"/p/" + business.slug}
              title="Customer portal"
              target="_blank"
              rel="noopener noreferrer"
            >
              <Link2 size={17} />
              <span>Customer portal</span>
            </Link>
          )}
          {local && (
            <Link href="/dev/inbox" title="Test inbox">
              <Mail size={17} />
              <span>Test inbox</span>
            </Link>
          )}
        </div>
      </aside>
      <div className="shell-main">
        <header className="app-header">
          <button
            className="btn ghost desktop"
            aria-label="Collapse navigation"
            onClick={() => setCompact(!compact)}
          >
            <PanelLeft size={17} />
          </button>
          <button
            className="btn ghost mobile"
            aria-label="Menu"
            onClick={() => setOpen(true)}
          >
            <Menu size={21} />
          </button>
          <Link href="/app" className="muted desktop">
            Workspace
          </Link>
          <ChevronRight size={14} className="muted desktop" />
          <strong className="crumb">{title}</strong>
          <div style={{ flex: 1 }} />
          {!isAdmin && (
            <form
              className="global-search"
              onSubmit={(e) => {
                e.preventDefault();
                router.push("/app/requests?q=" + encodeURIComponent(query));
              }}
            >
              <Search size={16} />
              <input
                placeholder="Search requests…"
                type="search"
                aria-label="Search requests"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </form>
          )}
          {role === "owner" &&
            business &&
            (pilot ? (
              <button
                type="button"
                className="btn sm primary quick"
                aria-label="Share portal"
                aria-haspopup="dialog"
                onClick={() => setSharing(true)}
              >
                <Share2 size={16} />
                <span>Share portal</span>
              </button>
            ) : (
              <Link
                className="btn sm primary quick"
                aria-label="New request"
                href="/app/new"
              >
                <Plus size={16} />
                <span>New request</span>
              </Link>
            ))}
          <Theme />
          {!isAdmin && (
            <Link
              className="btn ghost bell"
              aria-label={"Notifications, " + unread + " unread"}
              href="/app/notifications"
            >
              <Bell size={18} />
              {unread > 0 && <i />}
            </Link>
          )}
          <button
            aria-label="Profile menu"
            className="avatar"
            onClick={() => setMenu(!menu)}
          >
            {initials}
          </button>
          {menu && (
            <>
              <button
                className="dismiss"
                aria-label="Close profile menu"
                onClick={() => setMenu(false)}
              />
              <div className="panel profile-menu">
                <strong>{user.name}</strong>
                <small>{user.email}</small>
                <Link
                  className="btn ghost"
                  onClick={() => setMenu(false)}
                  href="/app/profile"
                >
                  <User size={16} />
                  My profile
                </Link>
                <div className="profile-policies">
                  <Link href="/privacy" target="_blank" rel="noreferrer">
                    Privacy policy
                  </Link>
                  <Link href="/terms" target="_blank" rel="noreferrer">
                    Terms
                  </Link>
                </div>
                <button
                  className="btn ghost"
                  onClick={() => act("auth/logout")}
                >
                  <LogOut size={16} />
                  Sign out
                </button>
              </div>
            </>
          )}
        </header>
        {sharing && business && role === "owner" && (
          <Modal title="Share your portal" onDismiss={() => setSharing(false)}>
            <div className="stack">
              <p>
                Send customers this public link or let them scan the QR code on
                their own device. Each order gets a private, single-use link.
              </p>
              <PortalLink name={business.name} slug={business.slug} />
              <small className="muted">
                Customers should open the order link in their usual browser.
                Keep the private link between the customer and their device.
              </small>
            </div>
          </Modal>
        )}
        <main className="work">
          {section === "profile" ? (
            <div className="stack max-w-xl">
              <h1>My profile</h1>
              <form
                className="panel stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  act(
                    "auth/profile",
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                }}
              >
                <label className="field">
                  Full name
                  <input name="name" required defaultValue={user.name} />
                </label>
                <label className="field">
                  Phone
                  <input name="phone" defaultValue={user.phone} />
                </label>
                <p>{user.email}</p>
                <button className="btn primary">Save profile</button>
              </form>
              {!isAdmin && (
                <div className="panel stack">
                  <h2>Workspaces</h2>
                  {(pilot
                    ? nav.memberships
                    : [
                        ...nav.memberships,
                        { id: "personal", name: "My customer orders" },
                      ]
                  ).map((m) => (
                    <button
                      key={m.id}
                      className="btn"
                      disabled={(business?.id || "personal") === m.id}
                      onClick={() => act("auth/switch", { id: m.id })}
                    >
                      {m.name}
                    </button>
                  ))}
                  <Link href="/onboarding" className="link">
                    Create a workspace
                  </Link>
                </div>
              )}
              <button className="btn" onClick={() => act("auth/logout")}>
                Sign out
              </button>
            </div>
          ) : section === "notifications" ? (
            <div className="stack max-w-3xl">
              <div className="row justify-between">
                <h1>Notifications</h1>
                <button
                  className="btn"
                  disabled={!unread}
                  onClick={() => act("workspace/read", { id: "all" })}
                >
                  <CheckCheck size={16} />
                  Mark all read
                </button>
              </div>
              {nav.notifications.length === 0 && (
                <p className="muted">You’re up to date.</p>
              )}
              {nav.notifications.map((n) => (
                <Link
                  className="panel stack"
                  href={n.href}
                  key={n.id}
                  onClick={() => {
                    if (!n.read_at) void api("workspace/read", { id: n.id });
                  }}
                >
                  <div className="row">
                    <strong>{n.title}</strong>
                    {!n.read_at && <span className="badge">Unread</span>}
                    <small className="muted">
                      {new Date(n.created_at).toLocaleString("en-GB", {
                        timeZone: "Asia/Colombo",
                      })}
                    </small>
                  </div>
                  <p>{n.body}</p>
                </Link>
              ))}
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
