import Link from "next/link";
import { CalendarDays, ChevronRight, FileText, ImageIcon } from "lucide-react";
import type { FileInfo } from "@/lib/types";
import { colomboDay } from "@/lib/finance";
import {
  STATUS_LABELS,
  type Status,
  type CreativeRequest,
} from "@/lib/workflow";
import css from "./requests.module.css";

export type Job = Pick<
  CreativeRequest,
  | "id"
  | "title"
  | "reference"
  | "status"
  | "due_date"
  | "priority"
  | "category"
  | "created_at"
  | "updated_at"
> & {
  customer: string;
  designer: string | null;
  studio: string;
  slug: string;
  number: number | null;
  file: FileInfo | null;
};
export const active = (r: Job) =>
  r.status !== "cancelled" && r.status !== "completed";
export const overdue = (r: Job) =>
  active(r) && r.due_date && r.due_date < colomboDay();
export const href = (r: Job) => "/app/requests/" + r.id;
export const dueOrder = (a: Job, b: Job) =>
  (a.due_date || "z").localeCompare(b.due_date || "z");
export const dateLabel = (s: string) =>
  new Date(s).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Colombo",
  });
const shorthand: Partial<Record<Status, string>> = {
  pending: "Pending approval",
  awaiting_info: "Awaiting info",
  ready: "Ready to collect",
};
export function StatusTag({ status }: { status: Status }) {
  return (
    <span className={css.tag} data-stage={status}>
      {shorthand[status] ?? STATUS_LABELS[status]}
    </span>
  );
}
function Thumb({ file }: { file: FileInfo | null }) {
  return (
    <div className={css.thumb}>
      {file?.mime.startsWith("image/") ? (
        <img loading="lazy" alt="" src={file.url} />
      ) : file ? (
        <FileText size={20} />
      ) : (
        <ImageIcon size={19} />
      )}
    </div>
  );
}
function Deadline({ job }: { job: Job }) {
  return (
    <span className={overdue(job) ? css.late : css.date}>
      {job.due_date ? dateLabel(job.due_date) : "—"}
    </span>
  );
}

export function JobTable({
  jobs,
  customer = false,
  summary = false,
}: {
  jobs: Job[];
  customer?: boolean;
  summary?: boolean;
}) {
  return (
    <table className={css.jobs} data-summary={summary}>
      <thead>
        <tr>
          <th>Request</th>
          <th>{customer ? "Studio" : "Customer"}</th>
          {!summary && <th>Designer</th>}
          <th>Status</th>
          <th>Due date</th>
          <th aria-label="Open" />
        </tr>
      </thead>
      <tbody>
        {jobs.map((job) => (
          <tr key={job.id}>
            <td>
              <Link className={css.job} prefetch={false} href={href(job)}>
                <Thumb file={job.file} />
                <div>
                  <strong>{job.title}</strong>
                  <small>
                    {job.reference}
                    {job.number && " · v" + job.number}
                  </small>
                </div>
              </Link>
            </td>
            <td>{customer ? job.studio : job.customer}</td>
            {!summary && <td>{job.designer || "Unassigned"}</td>}
            <td>
              <StatusTag status={job.status} />
            </td>
            <td>
              <Deadline job={job} />
            </td>
            <td>
              <ChevronRight size={15} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Gallery({ jobs }: { jobs: Job[] }) {
  return (
    <div className={css.gallery}>
      {jobs.map((job) => (
        <Link
          key={job.id}
          prefetch={false}
          className={css.tile}
          href={href(job)}
        >
          <Thumb file={job.file} />
          <div>
            <div className={css.split}>
              <strong>{job.title}</strong>
              <span className="badge">v{job.number}</span>
            </div>
            <small>
              {job.reference} · {job.category}
            </small>
            <StatusTag status={job.status} />
          </div>
        </Link>
      ))}
    </div>
  );
}

const lanes: { name: string; statuses: Status[] }[] = [
  { name: "Intake", statuses: ["new", "review", "awaiting_info", "quotation"] },
  { name: "Design", statuses: ["assigned", "designing", "changes"] },
  { name: "Proofing", statuses: ["pending"] },
  { name: "Production", statuses: ["approved", "production"] },
  { name: "Handover", statuses: ["ready", "delivery"] },
  { name: "Closed", statuses: ["completed", "cancelled"] },
];
export function Board({ jobs, customer }: { jobs: Job[]; customer: boolean }) {
  return (
    <div className={css.board}>
      {lanes.map(({ name, statuses }) => {
        const subset = jobs.filter((j) => statuses.includes(j.status));
        if (!subset.length) return null;
        return (
          <section key={name}>
            <div className={css.split}>
              <h2>{name}</h2>
              <span>{subset.length}</span>
            </div>
            {subset.map((j) => (
              <Link
                className={css.ticket}
                prefetch={false}
                key={j.id}
                href={href(j)}
              >
                <div className={css.split}>
                  <small>{j.reference}</small>
                  {["urgent", "high"].includes(j.priority) && (
                    <small className={css.late}>{j.priority}</small>
                  )}
                </div>
                <strong>{j.title}</strong>
                <small>{customer ? j.studio : j.customer}</small>
                <StatusTag status={j.status} />
                <div className={css.foot}>
                  <CalendarDays size={14} />
                  <Deadline job={j} />
                  <small>{j.designer || "Unassigned"}</small>
                </div>
              </Link>
            ))}
          </section>
        );
      })}
    </div>
  );
}
