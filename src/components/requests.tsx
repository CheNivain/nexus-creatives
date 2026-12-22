"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Columns3,
  FileStack,
  Inbox,
  ListFilter,
  Printer,
  RotateCcw,
  Search,
  Table2,
} from "lucide-react";
import { api } from "@/lib/api";
import type { Session } from "@/lib/types";
import { colomboDay, currency } from "@/lib/finance";
import { STATUS_LABELS, STATUSES } from "@/lib/workflow";
import {
  JobTable,
  Gallery,
  Board,
  dateLabel,
  active,
  overdue,
  href,
  dueOrder,
  type Job,
} from "./request-rows";
import css from "./requests.module.css";

const pilot = process.env.NEXT_PUBLIC_PILOT === "1";

type Records = {
  requests: Job[];
  financial?: { revenue: number; outstanding: number };
};
const sections: Record<string, string> = {
  requests: "All requests",
  assigned: "My assignments",
  approvals: "Pending approvals",
  revisions: "Revision requests",
  production: "Production queue",
  artwork: "Artwork library",
  board: "Kanban board",
};
const createdDay = (job: Job) =>
  new Date(Date.parse(job.created_at) + 330 * 60000).toISOString().slice(0, 10);

export function Requests({
  session,
  section,
  q,
}: {
  session: Session;
  section: string;
  q: string;
}) {
  const [data, setData] = useState<Records>(),
    [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    api<Records>("workspace/list")
      .then((r) => {
        if (!cancelled) setData(r);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  if (error)
    return (
      <div className="panel stack items-start">
        <p role="alert">{error}</p>
        <button className="btn" onClick={() => location.reload()}>
          Try again
        </button>
      </div>
    );
  if (!data)
    return (
      <div
        className="stack animate-pulse"
        role="status"
        aria-label="Loading requests"
      >
        <div className="h-10 w-48 rounded bg-[var(--border)]" />
        <div className="h-24 rounded-xl bg-[var(--border)]" />
        <div className="h-80 rounded-xl bg-[var(--border)]" />
      </div>
    );
  return section ? (
    <Queue session={session} jobs={data.requests} section={section} q={q} />
  ) : (
    <Overview session={session} data={data} />
  );
}

function Overview({
  session,
  data: { requests: jobs, financial },
}: {
  session: Session;
  data: Records;
}) {
  const count = (status: Job["status"]) =>
    jobs.filter((j) => j.status === status).length;
  const stats = [
    [
      "Active requests",
      jobs.filter(active).length,
      FileStack,
      "requests",
      "primary",
    ],
    ["Pending approvals", count("pending"), Clock3, "approvals", "amber"],
    ["Changes requested", count("changes"), RotateCcw, "revisions", "danger"],
    ["In production", count("production"), Printer, "production", "blue"],
  ] as const;
  const today = colomboDay();
  const upcoming = jobs
    .filter((j) => active(j) && j.due_date && j.due_date >= today)
    .sort(dueOrder)
    .slice(0, 5);
  const latest = [...jobs]
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, 5);
  const daily = Array.from({ length: 14 }, (_, i) => {
    const day = colomboDay(i - 13);
    return { day, value: jobs.filter((j) => createdDay(j) === day).length };
  });
  const peak = Math.max(...daily.map((d) => d.value), 1);
  const designers = Array.from(
    new Set(jobs.map((j) => j.designer).filter(Boolean)),
  );
  return (
    <div className={css.page}>
      <div className={css.split}>
        <h1>Welcome back, {session.user.name.split(" ")[0]}</h1>
        <span className="muted">
          {new Date().toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "long",
            timeZone: "Asia/Colombo",
          })}
        </span>
      </div>
      <div className={css.stats}>
        {stats.map(([title, value, Icon, target, tone]) => (
          <Link
            href={"/app/" + target}
            key={title}
            prefetch={false}
            className={css.stat}
          >
            <div>
              <span>{title}</span>
              <strong>{value}</strong>
            </div>
            <i style={{ color: "var(--" + tone + ")" }}>
              <Icon size={19} />
            </i>
          </Link>
        ))}
      </div>
      {!jobs.length ? (
        <Empty session={session} />
      ) : (
        <>
          <div className={css.overview}>
            <section className={css.card}>
              <div className={css.heading}>
                <h2>Recent requests</h2>
                <Link href="/app/requests" className="link">
                  View all <ArrowRight size={14} />
                </Link>
              </div>
              <JobTable jobs={jobs.slice(0, 5)} summary />
            </section>
            <section className={css.card}>
              <div className={css.heading}>
                <h2>Upcoming deadlines</h2>
              </div>
              {upcoming.length ? (
                upcoming.map((j) => (
                  <Link
                    className={css.line}
                    key={j.id}
                    href={href(j)}
                    prefetch={false}
                  >
                    <time>
                      {dateLabel(j.due_date!)
                        .split(" ")
                        .reverse()
                        .map((p) => (
                          <span key={p}>{p}</span>
                        ))}
                    </time>
                    <div>
                      <strong>{j.title}</strong>
                      <small>
                        {j.designer || "Unassigned"} ·{" "}
                        {j.due_date === today ? "Today" : j.reference}
                      </small>
                    </div>
                  </Link>
                ))
              ) : (
                <p className="muted p-5">No upcoming deadlines.</p>
              )}
            </section>
          </div>
          <div className={css.lower}>
            <section className={css.card}>
              <div className={css.heading}>
                <h2>Request volume</h2>
                <small>14 days</small>
              </div>
              <div className={css.chart}>
                {daily.map(({ day, value }) => (
                  <div
                    key={day}
                    title={dateLabel(day) + " · " + value + " requests"}
                  >
                    <span>{value}</span>
                    <i
                      style={{
                        height: Math.max((value / peak) * 78, 2) + "px",
                      }}
                    />
                  </div>
                ))}
              </div>
              <div className={css.axis}>
                <small>{dateLabel(daily[0].day)}</small>
                <small>Today</small>
              </div>
              <div className={css.totals}>
                <span>{count("new")} new</span>
                <span>{jobs.filter(overdue).length} overdue</span>
                <span>{count("completed")} completed</span>
              </div>
            </section>
            <section className={css.card}>
              <div className={css.heading}>
                <h2>Recent activity</h2>
                <Link className="link" href="/app/notifications">
                  Inbox
                </Link>
              </div>
              {latest.map((j) => (
                <Link
                  key={j.id}
                  href={href(j)}
                  className={css.update}
                  prefetch={false}
                >
                  <span>{j.reference}</span>
                  <strong>{STATUS_LABELS[j.status]}</strong>
                </Link>
              ))}
            </section>
            <section className={css.card}>
              <div className={css.heading}>
                <h2>{financial ? "Financial summary" : "My workload"}</h2>
                {financial && (
                  <Link className="link" href="/app/analytics">
                    Analytics
                  </Link>
                )}
              </div>
              {financial && (
                <>
                  <Link href="/app/payments" className={css.update}>
                    Monthly revenue
                    <strong>{currency(financial.revenue)}</strong>
                  </Link>
                  <Link href="/app/invoices" className={css.update}>
                    Outstanding
                    <strong>{currency(financial.outstanding)}</strong>
                  </Link>
                </>
              )}
              {designers.map((d) => (
                <div className={css.update} key={d}>
                  {d}
                  <strong>
                    {jobs.filter((j) => j.designer === d && active(j)).length}{" "}
                    active
                  </strong>
                </div>
              ))}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function Empty({ session, reset }: { session: Session; reset?: () => void }) {
  return (
    <div className={css.empty}>
      <Inbox />
      <h2>{reset ? "No matching requests" : "No requests here yet"}</h2>
      {reset ? (
        <button className="btn" onClick={reset}>
          Clear filters
        </button>
      ) : pilot && session.role === "owner" && session.business ? (
        <>
          <p className="muted">
            Use Share portal to send customers your order form or show them the
            QR code.
          </p>
          <Link
            className="btn"
            href={"/p/" + session.business.slug}
            target="_blank"
            rel="noopener noreferrer"
          >
            Preview customer portal
            <ArrowRight size={16} />
          </Link>
        </>
      ) : !pilot && session.role === "owner" ? (
        <Link className="btn" href="/app/new">
          Create a request
        </Link>
      ) : (
        <p className="muted">
          New orders will appear here as they become available.
        </p>
      )}
    </div>
  );
}

function Queue({
  session,
  jobs,
  section,
  q,
}: {
  session: Session;
  jobs: Job[];
  section: string;
  q: string;
}) {
  const customer = !pilot && session.role === "customer",
    production = section === "production",
    artwork = section === "artwork";
  const [view, setView] = useState(section === "board" ? "board" : "table");
  const [filters, setFilters] = useState(false);
  const [page, setPage] = useState(0);
  const defaults = {
    query: "",
    status: "",
    customer: "",
    designer: "",
    category: "",
    from: "",
    to: "",
    sort: production ? "due" : "new",
  };
  const [filter, setFilter] = useState({ ...defaults, query: q });
  function change(key: keyof typeof filter, value: string) {
    setFilter((prev) => ({ ...prev, [key]: value }));
    setPage(0);
  }
  function reset() {
    setFilter(defaults);
    setPage(0);
  }
  const enabled = Object.keys(filter).some(
    (k) => k !== "sort" && filter[k as keyof typeof filter],
  );
  const source = jobs.filter((j) => {
    switch (section) {
      case "approvals":
        return j.status === "pending";
      case "revisions":
        return j.status === "changes";
      case "production":
        return [
          "approved",
          "production",
          "ready",
          "delivery",
          "completed",
        ].includes(j.status);
      case "artwork":
        return !!j.file;
      case "assigned":
        return session.role === "designer";
      default:
        return true;
    }
  });
  const results = source.filter(
    (j) =>
      (!filter.status || j.status === filter.status) &&
      (!filter.category || j.category === filter.category) &&
      (!filter.customer ||
        (customer ? j.studio : j.customer) === filter.customer) &&
      (!filter.designer || j.designer === filter.designer) &&
      (!filter.from || createdDay(j) >= filter.from) &&
      (!filter.to || createdDay(j) <= filter.to) &&
      [j.reference, j.title, j.designer, j.customer, j.category, j.studio]
        .join(" ")
        .toLowerCase()
        .includes(filter.query.toLowerCase().trim()),
  );
  if (filter.sort === "due")
    results.sort(
      (a, b) => Number(active(b)) - Number(active(a)) || dueOrder(a, b),
    );
  if (filter.sort === "old") results.reverse();
  if (filter.sort === "title")
    results.sort((a, b) => a.title.localeCompare(b.title));
  if (filter.sort === "updated")
    results.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const size = artwork ? 12 : 10,
    first = page * size;
  const rows = results.slice(first, first + size);
  const board = !artwork && view === "board";
  const title =
    customer && section === "requests" ? "My orders" : sections[section];
  return (
    <div className={css.page}>
      <div className={css.split}>
        <div className="row">
          <h1>{title}</h1>
          <span className="badge">{results.length}</span>
        </div>
        {!artwork && (
          <div className={css.switcher}>
            <button aria-pressed={!board} onClick={() => setView("table")}>
              <Table2 size={15} />
              Table
            </button>
            <button aria-pressed={board} onClick={() => setView("board")}>
              <Columns3 size={15} />
              Board
            </button>
          </div>
        )}
      </div>
      <div className={css.toolbar}>
        <label>
          <Search size={16} />
          <input
            type="search"
            aria-label="Find a request"
            placeholder="Search by project, reference or name"
            value={filter.query}
            onChange={(e) => change("query", e.target.value)}
          />
        </label>
        {section !== "approvals" && section !== "revisions" && (
          <select
            aria-label="Status"
            value={filter.status}
            onChange={(e) => change("status", e.target.value)}
          >
            <option value="">All statuses</option>
            {STATUSES.filter((s) => source.some((j) => j.status === s)).map(
              (s) => (
                <option value={s} key={s}>
                  {STATUS_LABELS[s]}
                </option>
              ),
            )}
          </select>
        )}
        <select
          aria-label="Sort requests"
          value={filter.sort}
          onChange={(e) => change("sort", e.target.value)}
        >
          <option value="new">Newest first</option>
          <option value="updated">Last updated</option>
          <option value="old">Oldest first</option>
          <option value="due">Due date</option>
          <option value="title">Project name</option>
        </select>
        <button
          className="btn"
          aria-expanded={filters}
          onClick={() => setFilters(!filters)}
        >
          <ListFilter size={17} />
          Filters
        </button>
        {enabled && (
          <button onClick={reset} className="link">
            Reset
          </button>
        )}
      </div>
      {filters && (
        <div className={css.filters}>
          {(["customer", "designer", "category"] as const).map((field) => (
            <label key={field} className="field">
              {field === "customer" && customer ? "Studio" : field}
              <select
                value={filter[field]}
                onChange={(e) => change(field, e.target.value)}
              >
                <option value="">All</option>
                {Array.from(
                  new Set(
                    source
                      .map((j) =>
                        field === "customer" && customer ? j.studio : j[field],
                      )
                      .filter(Boolean),
                  ),
                )
                  .sort()
                  .map((s) => (
                    <option key={s}>{s}</option>
                  ))}
              </select>
            </label>
          ))}
          <label className="field">
            Created from
            <input
              type="date"
              value={filter.from}
              max={filter.to || undefined}
              onChange={(e) => change("from", e.target.value)}
            />
          </label>
          <label className="field">
            Created to
            <input
              type="date"
              value={filter.to}
              min={filter.from || undefined}
              onChange={(e) => change("to", e.target.value)}
            />
          </label>
        </div>
      )}
      {!results.length ? (
        <Empty session={session} reset={enabled ? reset : undefined} />
      ) : board ? (
        <Board jobs={results} customer={customer} />
      ) : (
        <>
          {artwork ? (
            <Gallery jobs={rows} />
          ) : (
            <section className={css.card}>
              <JobTable jobs={rows} customer={customer} />
            </section>
          )}
          <div className={css.pagination}>
            <span>
              {first + 1}–{first + rows.length} of {results.length}
            </span>
            <button
              className="btn sm"
              disabled={!page}
              onClick={() => setPage(page - 1)}
              aria-label="Previous page"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              className="btn sm"
              disabled={first + size >= results.length}
              onClick={() => setPage(page + 1)}
              aria-label="Next page"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </>
      )}
      {customer && source.length > 0 && (
        <div className="row">
          {Array.from(new Map(source.map((j) => [j.slug, j.studio]))).map(
            ([slug, studio]) => (
              <Link key={slug} href={"/p/" + slug} className="link row">
                <CheckCheck size={16} />
                Order from {studio}
              </Link>
            ),
          )}
        </div>
      )}
    </div>
  );
}
