"use client";

import { useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { RotateCcw } from "lucide-react";
import { colomboDay, currency, type AnalyticsData } from "@/lib/finance";
import { STATUSES, STATUS_LABELS } from "@/lib/workflow";
import type { Session } from "@/lib/types";
import { Loading, useFinance } from "./common";
import styles from "./finance.module.css";

function defaults() {
  return {
    from: colomboDay(-89),
    to: colomboDay(),
    customer: "",
    designer: "",
    status: "",
    category: "",
  };
}

function label(value: string, monthly: boolean) {
  return new Date(value).toLocaleDateString("en-GB", {
    month: "short",
    ...(monthly ? { year: "2-digit" } : { day: "numeric" }),
    timeZone: "Asia/Colombo",
  });
}

function Volume({ data, monthly }: { data: AnalyticsData; monthly: boolean }) {
  return (
    <section className="panel stack">
      <h2>Request volume</h2>
      <div className={styles.legend}>
        <span>Submitted</span>
        <span>Now completed</span>
      </div>
      <div className={styles.graph}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={data.series}
            margin={{ top: 4, right: 15, left: 0, bottom: 0 }}
          >
            <defs>
              <linearGradient id="request-volume" x1="0" y1="0" x2="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="var(--primary)"
                  stopOpacity={0.2}
                />
                <stop
                  offset="100%"
                  stopColor="var(--primary)"
                  stopOpacity={0.01}
                />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="date"
              tickFormatter={(value) => label(value, monthly)}
              tick={{ fontSize: 12, fill: "var(--muted)" }}
              axisLine={false}
              tickLine={false}
              minTickGap={26}
              dy={6}
            />
            <YAxis
              allowDecimals={false}
              width={30}
              tick={{ fontSize: 12, fill: "var(--muted)" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              labelFormatter={(value) => label(String(value), monthly)}
              contentStyle={{
                background: "var(--panel)",
                borderColor: "var(--border)",
                borderRadius: 10,
              }}
            />
            <Area
              name="Submitted"
              type="monotone"
              dataKey="requests"
              stroke="var(--primary)"
              strokeWidth={2.5}
              fill="url(#request-volume)"
              isAnimationActive={false}
              dot={data.series.length < 6}
            />
            <Area
              name="Now completed"
              type="monotone"
              dataKey="completed"
              stroke="var(--success)"
              strokeWidth={2}
              fill="none"
              isAnimationActive={false}
              dot={data.series.length < 6}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function Report({ data, monthly }: { data: AnalyticsData; monthly: boolean }) {
  const measures = [
    ["Total requests", data.requests],
    ["Active requests", data.active],
    ["Overdue", data.overdue],
    ["Completed", data.completed],
    ["Verified payments", currency(data.revenue)],
    ["Outstanding", currency(data.outstanding)],
    [
      "Average approval time",
      data.turnaround === null ? "—" : data.turnaround.toFixed(1) + " h",
    ],
    [
      "Revisions per proofed job",
      data.revisions === null ? "—" : data.revisions.toFixed(1),
    ],
  ];
  return (
    <>
      <dl className={styles.measures}>
        {measures.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <div className={styles.charts}>
        <Volume data={data} monthly={monthly} />
        <section className="panel stack">
          <h2>Current status</h2>
          <div className={styles.statuses}>
            {data.statuses.map((row) => (
              <div key={row.status}>
                <div className={styles.split}>
                  {STATUS_LABELS[row.status]}
                  <strong>{row.count}</strong>
                </div>
                <progress value={row.count} max={data.requests} />
              </div>
            ))}
          </div>
        </section>
      </div>
      <section className="panel stack">
        <h2>Designer workload</h2>
        {!data.workload.length ? (
          <p className="muted">No assigned designers in this selection.</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Designer</th>
                  <th>Active</th>
                  <th>Overdue</th>
                  <th>Pending approval</th>
                  <th>Revisions needed</th>
                </tr>
              </thead>
              <tbody>
                {data.workload.map((person) => (
                  <tr key={person.id}>
                    <td>{person.name}</td>
                    <td>{person.active}</td>
                    <td>{person.overdue}</td>
                    <td>{person.pending}</td>
                    <td>{person.changes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

export function Analytics({ session }: { session: Session }) {
  const [filters, setFilters] = useState(defaults);
  const { data, error, previous } = useFinance<AnalyticsData>(
    "analytics",
    filters,
  );
  const options = data ?? previous;
  const [revision, setRevision] = useState(0);
  function clear() {
    setFilters(defaults());
    setRevision((r) => r + 1);
  }
  return (
    <div className={styles.page}>
      <div className={styles.split}>
        <h1>Analytics</h1>
        <button className="btn sm" onClick={clear}>
          <RotateCcw size={14} />
          Reset filters
        </button>
      </div>
      <p className="muted">
        Current results for requests submitted to {session.business?.name}{" "}
        during the selected dates in Sri Lanka.
      </p>
      <form
        className={"panel " + styles.filters}
        key={revision}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          setFilters(Object.fromEntries(form) as ReturnType<typeof defaults>);
        }}
      >
        <label className="field">
          From
          <input type="date" name="from" defaultValue={filters.from} required />
        </label>
        <label className="field">
          To
          <input type="date" name="to" defaultValue={filters.to} required />
        </label>
        <label className="field">
          Customer
          <select name="customer" defaultValue={filters.customer}>
            <option value="">All customers</option>
            {(options?.customers ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Designer
          <select name="designer" defaultValue={filters.designer}>
            <option value="">All designers</option>
            {(options?.designers ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Status
          <select name="status" defaultValue={filters.status}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Category
          <select name="category" defaultValue={filters.category}>
            <option value="">All categories</option>
            {(options?.categories ?? []).map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>
        <button className="btn primary" disabled={!data && !error}>
          Apply filters
        </button>
      </form>
      {!data ? (
        <Loading error={error} />
      ) : !data.requests ? (
        <section className={"panel " + styles.empty}>
          <h2>No matching requests</h2>
          <p className="muted">Widen the date range or clear the filters.</p>
        </section>
      ) : (
        <Report
          data={data}
          monthly={
            Date.parse(filters.to) - Date.parse(filters.from) >= 60 * 86400000
          }
        />
      )}
    </div>
  );
}
