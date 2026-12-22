"use client";

import { CalendarDays, CreditCard } from "lucide-react";
import type { Plan, Session } from "@/lib/types";
import { type Usage, formatBytes, formatRupees } from "@/lib/manage";
import { dateLabel, Meter, Notice, PageTitle, Waiting } from "./shared";
import { useRecords } from "./use-records";
import css from "./manage.module.css";

const pilot = process.env.NEXT_PUBLIC_PILOT === "1";

export function Quotas({ business, plan }: { business: Usage; plan: Plan }) {
  return (
    <div className={css.parts}>
      <Meter name="Staff seats" value={business.seats} max={plan.staff_limit} />
      <Meter
        name="Requests this month"
        value={business.requests}
        max={plan.request_limit}
      />
      {pilot ? (
        <div>
          <strong>Files in this shop · {formatBytes(business.bytes)}</strong>
          <p>
            Up to 3 MiB per submission. All shops share a 300 MiB pilot limit.
            Storage carries over each month.
          </p>
        </div>
      ) : (
        <Meter
          name="Storage"
          value={business.bytes}
          max={plan.storage_limit}
          label={`${formatBytes(business.bytes)} of ${formatBytes(plan.storage_limit)}`}
        />
      )}
    </div>
  );
}

export function Subscription({ session }: { session: Session }) {
  const { records, error } = useRecords<{ business: Usage; plans: Plan[] }>(
    "usage",
  );
  if (!records) return <Waiting error={error} />;
  const { business, plans } = records;
  const plan = plans.find((p) => p.id === business.plan_id);
  if (!plan) return <Notice error>Current plan unavailable.</Notice>;
  return (
    <section className={css.workspace}>
      <PageTitle title="Subscription & usage" />
      <div className={css.card}>
        <div className={css.head}>
          <h2>
            <CreditCard size={18} />
            {plan.name}
          </h2>
          <span className={css.state} data-status={business.status}>
            {business.status}
          </span>
        </div>
        <p>
          {session.business?.name} ·{" "}
          {pilot
            ? "Pilot access · No automatic billing"
            : formatRupees(plan.price) + " per month"}
        </p>
        {business.status === "trial" && (
          <span className={css.trial}>
            <CalendarDays size={15} />
            Trial end date · {dateLabel(business.trial_ends_at)}
          </span>
        )}
        <Quotas business={business} plan={plan} />
        <small>
          Request usage resets on the first day of each month in Sri Lanka.
        </small>
      </div>
      <h2>Last 30 days</h2>
      <div className={css.stats}>
        <div className={css.card}>
          Requests received<h2>{business.orders_30d}</h2>
        </div>
        <div className={css.card}>
          New files<h2>{business.uploads_30d}</h2>
        </div>
        <div className={css.card}>
          Average file size<h2>{formatBytes(business.average_file)}</h2>
        </div>
        <div className={css.card}>
          Storage added<h2>{formatBytes(business.volume_30d)}</h2>
        </div>
      </div>
      {pilot && business.orders_30d > 0 && (
        <p>
          <strong>
            Estimated storage per request ·{" "}
            {formatBytes(
              Math.max(
                0,
                Math.round(business.volume_30d / business.orders_30d),
              ),
            )}
          </strong>
          <br />
          Files added in the last 30 days divided by new requests in that
          period.
        </p>
      )}
      <small>
        Includes references, proofs, payment receipts and branding. Storage use
        accumulates across months.
      </small>
      <h2>
        {pilot ? "Proposed plans · Indicative prices" : "Available plans"}
      </h2>
      <div className={css.trio}>
        {plans.map((p) => (
          <div key={p.id} className={css.card}>
            <h2>
              {p.name}{" "}
              {p.id === plan.id && <span className="badge">Current</span>}
            </h2>
            <strong>{formatRupees(p.price)} / month</strong>
            <p>
              {p.staff_limit} staff seats
              <br />
              {p.request_limit} requests per month
              <br />
              {pilot
                ? "Pilot storage limits apply"
                : formatBytes(p.storage_limit) + " storage"}
            </p>
          </div>
        ))}
      </div>
      <small>
        Contact your Nexus Creatives administrator to change or activate your
        plan. There are no automatic charges.
      </small>
    </section>
  );
}
