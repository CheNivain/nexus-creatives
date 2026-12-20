import { z } from "zod";
import { colomboDay } from "@/lib/finance";
import { STATUSES } from "@/lib/workflow";
import { db } from "./core";

const filters = z.object({
  from: z.iso.date(), to: z.iso.date(),
  customer: z.uuid().or(z.literal("")),
  designer: z.uuid().or(z.literal("")),
  category: z.string().max(120),
  status: z.enum(STATUSES).or(z.literal("")),
}).refine(f => f.from <= f.to, "Start date must be on or before the end date.");

// All measures describe the same set of requests by date submitted (Colombo).
// One-to-many aggregates are independent, so invoice and proof counts cannot
// multiply each other. A proof's turnaround starts when that version was sent.
export async function analytics(businessId: string, form: FormData) {
  const f = filters.parse(Object.fromEntries(form));
  const daily = Date.parse(f.to) - Date.parse(f.from) < 60 * 86400000;
  const grain = daily ? "day" : "month";
  const step = daily ? "1 day" : "1 month";
  const [customers, designers, categories, [stats]] = await Promise.all([
    db`select id,name from customers where business_id=${businessId} order by name`,
    db`select p.id,p.name from members m join profiles p on p.id=m.user_id
      where m.business_id=${businessId} and m.role='designer' order by p.name`,
    db`select distinct category from requests where business_id=${businessId} order by category`,
    db`
      with selected as materialized (
        select r.id,r.business_id,r.designer_id,r.status,
          date_trunc(${grain},r.created_at at time zone 'Asia/Colombo') as bucket,
          r.status not in ('cancelled','completed') as active,
          r.due_date < ${colomboDay()} and r.status not in ('cancelled','completed') as overdue
        from requests r
        where r.business_id=${businessId}
          and r.created_at >= (${f.from}::date::timestamp at time zone 'Asia/Colombo')
          and r.created_at < ((${f.to}::date + 1)::timestamp at time zone 'Asia/Colombo')
          ${f.customer ? db`and r.customer_id=${f.customer}` : db``}
          ${f.designer ? db`and r.designer_id=${f.designer}` : db``}
          ${f.category ? db`and r.category=${f.category}` : db``}
          ${f.status ? db`and r.status=${f.status}` : db``}
      ), volume as (
        select t.dt::date::text as date, count(s.id) as requests,
          count(s.id) filter(where s.status='completed') as completed
        from generate_series(date_trunc(${grain},${f.from}::timestamp),
          date_trunc(${grain},${f.to}::timestamp), ${step}::interval) t(dt)
        left join selected s on s.bucket=t.dt group by t.dt
      ), statuses as (
        select status,count(*) as count from selected group by status
      ), team as (
        select p.id,p.name,count(*) filter(where s.active) as active,
          count(*) filter(where s.overdue) as overdue,
          count(*) filter(where s.status='pending') as pending,
          count(*) filter(where s.status='changes') as changes
        from selected s join profiles p on p.id=s.designer_id group by p.id,p.name
      ), balances as (
        select sum(i.paid) as revenue,sum(i.outstanding) as outstanding
        from selected s join invoice_totals i on i.request_id=s.id and i.business_id=s.business_id
      ), timing as (
        select avg(extract(epoch from (a.created_at-v.created_at))/3600) as hours
        from selected s join approvals a on a.request_id=s.id and a.business_id=s.business_id
        join artwork_versions v on v.id=a.version_id and v.business_id=a.business_id
      ), changes as (
        select s.id, count(e.id) as revisions from selected s
        left join request_events e on s.business_id=e.business_id and s.id=e.request_id and e.kind='revision'
        where exists (select from artwork_versions v where v.business_id=s.business_id and v.request_id=s.id)
        group by s.id
      )
      select count(*)::int as requests, count(*) filter(where active)::int as active,
        count(*) filter(where overdue)::int as overdue, count(*) filter(where status='completed')::int as completed,
        coalesce((select revenue from balances),0)::float8 as revenue,
        coalesce((select outstanding from balances),0)::float8 as outstanding,
        (select hours from timing)::float8 as turnaround,
        (select avg(revisions) from changes)::float8 as revisions,
        (select json_agg(volume order by date) from volume) as series,
        coalesce((select json_agg(statuses order by count desc) from statuses),'[]'::json) as statuses,
        coalesce((select json_agg(team order by active desc,name) from team),'[]'::json) as workload
      from selected
    `,
  ]);
  return { ...stats, customers, designers, categories: categories.map(row => row.category) };
}
