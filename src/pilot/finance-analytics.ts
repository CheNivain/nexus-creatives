import { z } from "zod";
import { colomboDay, type AnalyticsData } from "@/lib/finance";
import { STATUSES, type Status } from "@/lib/workflow";
import type { State } from "./types";
import type { Ledger } from "./finance-ledger";

const filter = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    customer: z.uuid().or(z.literal("")),
    designer: z.uuid().or(z.literal("")),
    status: z.enum(STATUSES).or(z.literal("")),
    category: z.string().max(120),
  })
  .refine(
    (f) =>
      f.from <= f.to && Date.parse(f.to) - Date.parse(f.from) < 3660 * 86400000,
    "Select up to ten years in chronological order.",
  );

const dayInColombo = (timestamp: string) =>
  new Date(Date.parse(timestamp) + 330 * 60000).toISOString().slice(0, 10);
export function analytics(
  s: State,
  businessId: string,
  book: Ledger,
  form: FormData,
): AnalyticsData {
  const f = filter.parse(Object.fromEntries(form));
  const jobs = s.jobs.filter((j) => j.request.business_id === businessId);
  const today = colomboDay();
  const customers = s.customers
    .filter((c) => c.business_id === businessId)
    .map(({ id, name }) => ({ id, name }));
  const people = new Map(s.profiles.map((p) => [p.id, p.name]));
  const designers = s.members
    .filter((m) => m.business_id === businessId && m.role === "designer")
    .map((m) => ({ id: m.user_id, name: people.get(m.user_id) || "Designer" }));
  const categories = [...new Set(jobs.map((j) => j.request.category))].sort();
  const monthly = Date.parse(f.to) - Date.parse(f.from) >= 60 * 86400000;
  const bucket = (date: string) => (monthly ? date.slice(0, 7) + "-01" : date);
  const series = new Map<string, AnalyticsData["series"][number]>();
  const cursor = new Date(bucket(f.from));
  for (; cursor.getTime() <= Date.parse(f.to);) {
    const date = cursor.toISOString().slice(0, 10);
    series.set(date, { date, requests: 0, completed: 0 });
    if (monthly) cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  const team = new Map<string, AnalyticsData["workload"][number]>();
  const states = new Map<Status, number>();
  const ids = new Set<string>();
  let overdue = 0,
    active = 0,
    proofed = 0,
    changes = 0,
    hours = 0,
    turns = 0;
  for (const { request: r, versions, approvals, events } of jobs) {
    const date = dayInColombo(r.created_at);
    if (
      date < f.from ||
      date > f.to ||
      (f.customer && r.customer_id !== f.customer) ||
      (f.designer && r.designer_id !== f.designer) ||
      (f.category && r.category !== f.category) ||
      (f.status && r.status !== f.status)
    )
      continue;
    ids.add(r.id);
    const point = series.get(bucket(date))!;
    point.requests++;
    if (r.status === "completed") point.completed++;
    states.set(r.status, (states.get(r.status) || 0) + 1);
    const open = r.status !== "cancelled" && r.status !== "completed";
    const late = open && r.due_date !== null && r.due_date < today;
    if (open) active++;
    if (late) overdue++;
    if (r.designer_id) {
      const id = r.designer_id;
      const row = team.get(id) || {
        id,
        name: people.get(id) || "Designer",
        active: 0,
        overdue: 0,
        pending: 0,
        changes: 0,
      };
      if (open) row.active++;
      if (late) row.overdue++;
      if (r.status === "pending") row.pending++;
      if (r.status === "changes") row.changes++;
      team.set(id, row);
    }
    if (versions.length) {
      proofed++;
      changes += events.filter((e) => e.kind === "revision").length;
    }
    for (const a of approvals) {
      const version = versions.find((v) => v.id === a.version_id);
      if (!version) continue;
      turns++;
      hours +=
        (Date.parse(a.created_at) - Date.parse(version.created_at)) / 3600000;
    }
  }
  const statuses = Array.from(states, ([status, count]) => ({
    status,
    count,
  })).sort((a, b) => b.count - a.count);
  return {
    customers,
    designers,
    categories,
    requests: ids.size,
    active,
    overdue,
    completed: states.get("completed") || 0,
    ...book.summary(ids),
    turnaround: turns ? hours / turns : null,
    revisions: proofed ? changes / proofed : null,
    series: [...series.values()],
    statuses,
    workload: [...team.values()].sort((a, b) => b.active - a.active),
  };
}
