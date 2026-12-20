"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Building2, CircleDollarSign, Database, Timer } from "lucide-react";
import type { Session } from "@/lib/types";
import { formatBytes, formatRupees, type PlatformData, type Usage } from "@/lib/manage";
import { Directory, PageTitle, Waiting, Meter, dateLabel } from "./shared";
import { Editor, PlatformSettings, type Edit } from "./platform-edit";
import { useRecords } from "./use-records";
import css from "./manage.module.css";

const headings: Record<string,string> = {
  overview:"Platform overview", businesses:"Businesses", plans:"Subscription plans", users:"User accounts",
  storage:"Storage usage", analytics:"Platform analytics", audit:"Administrative activity", settings:"Platform settings"
};

function Status({item}: {item: Usage}) {
  const [now] = useState(Date.now);
  const state = item.status === "trial" && item.trial_ends_at && Date.parse(item.trial_ends_at) < now ? "expired" : item.status;
  return <span className={css.state} data-status={state}>{state}</span>;
}

function Summary({records, overview}: {records: PlatformData; overview: boolean}) {
  const {businesses, plans} = records;
  const data = plans.map(plan => {
    const subscriptions = businesses.filter(b => b.plan_id === plan.id);
    const paid = subscriptions.filter(b => b.status === "active").length;
    return {...plan, subscriptions: subscriptions.length, paid, revenue: paid * plan.price};
  });
  const bytes = businesses.reduce((sum,b) => sum + b.bytes, 0);
  const mrr = data.reduce((sum,p) => sum + p.revenue, 0);
  const requests = businesses.reduce((sum,b) => sum + b.requests,0);
  const pending = businesses.filter(b => b.status === "pending").length;
  const metrics = [
    {title:"Businesses",value:businesses.length,icon:Building2,href:"businesses"},
    {title:"Monthly recurring revenue",value:formatRupees(mrr),icon:CircleDollarSign,href:"plans"},
    {title:"Pending approval",value:pending,icon:Timer,href:"businesses"},
    {title:"Storage used",value:formatBytes(bytes),icon:Database,href:"storage"}
  ];
  return <>
    <div className={css.stats}>
      {metrics.map(({title,value,icon: Icon,href}) => (
        <Link key={title} href={"/app/platform/"+href} className={css.stat}>
          <span><Icon size={16}/>{title}</span>
          <strong>{value}</strong>
        </Link>
      ))}
    </div>
    <div className={css.card}>
      <div className={css.head}><h2>Subscription revenue</h2>
        <Link href="/app/platform/plans" className={css.inlineLink}>Manage plans <ArrowUpRight size={15}/></Link>
      </div>
      {data.map(plan => <div key={plan.id} className={css.revenue}>
        <div><strong>{plan.name}</strong><small>{plan.paid} active · {plan.subscriptions} total</small></div>
        <progress value={plan.revenue} max={mrr || 1} aria-label={plan.name + " share of revenue"}/>
        <b>{formatRupees(plan.revenue)}</b>
      </div>)}
      <small>Monthly estimate based on manually activated plans. Trials are excluded.</small>
    </div>
    {overview ? <div className={css.card}>
      <div className={css.head}><h2>Recent registrations</h2>
        <Link className={css.inlineLink} href="/app/platform/businesses">View all <ArrowUpRight size={15}/></Link>
      </div>
      {businesses.slice(0,6).map(b =>
        <div className={css.head} key={b.id}>
          <div><strong>{b.name}</strong><small>{dateLabel(b.created_at)}</small></div>
          <Status item={b}/>
        </div>)}
      {!businesses.length && <p>New registrations will appear here.</p>}
    </div> : <div className={css.card}>
      <h2>{requests.toLocaleString()} requests this month</h2>
      {data.map(plan => {
        const count = businesses.filter(b => b.plan_id === plan.id).reduce((sum,b) => sum + b.requests,0);
        return <Meter key={plan.id} name={plan.name} value={count} max={requests || 1}
          label={count.toLocaleString() + " requests"}/>;
      })}
    </div>}
  </>;
}

export function Platform({session,section}: {session: Session; section: string}) {
  const {records,error,reload} = useRecords<PlatformData>("platform");
  const [edit,setEdit] = useState<Edit | null>(null);
  if (!records) return <Waiting error={error}/>;
  const {businesses,plans,users,audit} = records;
  const planFor = (item: Usage) => plans.find(p => p.id === item.plan_id)!;
  const title = headings[section] ?? headings.overview;
  return <section className={css.workspace}>
    <PageTitle title={title}/>
    {(title === headings.overview || section === "analytics") && <Summary records={records} overview={section !== "analytics"}/>}
    {section === "businesses" && <Directory
      records={businesses}
      fields={[
        {label:"Workspace", render:r => <><strong>{r.name}</strong><small>/p/{r.slug}</small></>, order:r => r.name},
        {label:"Plan", render:r => planFor(r).name, order:r => r.plan_id},
        {label:"Status", render:r => <Status item={r}/>, order:r => r.status},
        {label:"Joined", render:r => dateLabel(r.created_at), order:r => r.created_at},
        {label:"Requests", render:r => r.requests, order:r => r.requests},
        {label:"Subscription", render:r => <button className="btn sm" onClick={() => setEdit({action:"subscription",item:r})}>Manage</button>}
      ]}
      filter={r => [r.name,r.slug,r.status,r.plan_id].join(" ")}
      placeholder="Search businesses, plans or status" empty="No registered businesses."
    />}
    {section === "storage" && <Directory
      records={businesses}
      fields={[
        {label:"Workspace", render:r => <strong>{r.name}</strong>, order:r => r.name},
        {label:"Plan", render:r => planFor(r).name, order:r => r.plan_id},
        {label:"Storage usage", render:r => <Meter name={formatBytes(r.bytes)} max={planFor(r).storage_limit} value={r.bytes}
          label={"of "+formatBytes(planFor(r).storage_limit)}/>, order:r => r.bytes},
        {label:"Remaining", render:r => formatBytes(Math.max(0, planFor(r).storage_limit - r.bytes)), order:r => planFor(r).storage_limit - r.bytes}
      ]}
      filter={r => [r.name,r.slug,r.plan_id].join(" ")}
      placeholder="Search workspaces" empty="No usage recorded."
    />}
    {section === "plans" && <div className={css.trio}>{plans.map(plan =>
      <div className={css.card} key={plan.id}>
        <h2>{plan.name}</h2>
        <strong>{formatRupees(plan.price)} / month</strong>
        <p>{plan.staff_limit} staff seats<br/>{plan.request_limit.toLocaleString()} requests per month<br/>{formatBytes(plan.storage_limit)} storage</p>
        <button className="btn" onClick={() => setEdit({action:"plan",item:plan})}>Edit plan</button>
      </div>
    )}</div>}
    {section === "users" && <Directory
      records={users}
      fields={[
        {label:"Account", render:r => <><strong>{r.name}</strong><small>{r.email}</small></>, order:r => r.name},
        {label:"Registered", render:r => dateLabel(r.created_at), order:r => r.created_at},
        {label:"Status", render:r => <span className={css.state} data-status={r.disabled ? "suspended" : "active"}>{r.disabled ? "Disabled" : "Enabled"}</span>},
        {label:"Access", render:r => r.platform_admin ? session.user.id === r.id ? "You" : "Platform admin" :
          <button className="btn sm" onClick={() => setEdit({action:"account",item:r})}>{r.disabled ? "Enable" : "Disable"}</button>}
      ]}
      filter={r => [r.name,r.email].join(" ")}
      placeholder="Search name or email" empty="No registered accounts."
    />}
    {section === "audit" && <Directory
      records={audit}
      fields={[
        {label:"Time (Sri Lanka)", render:r => dateLabel(r.created_at,true), order:r => r.created_at},
        {label:"Administrator", render:r => r.name || "System", order:r => r.name || ""},
        {label:"Workspace", render:r => r.business || "Platform", order:r => r.business || ""},
        {label:"Event", render:r => r.action, order:r => r.action},
        {label:"Record", render:r => <details><summary>Details</summary>
          <dl>{Object.entries(r.details).map(([key,value]) => <div key={key}>{key.replaceAll("_"," ")} · {String(value)}</div>)}</dl>
        </details>}
      ]}
      filter={r => [r.name,r.business,r.action].join(" ")}
      placeholder="Search admin, business or event" empty="No administrative events yet."
    />}
    {section === "settings" && <PlatformSettings config={records.config} reload={reload}/>}
    {edit && <Editor edit={edit} plans={plans} close={() => setEdit(null)} reload={reload}/>}
  </section>;
}
