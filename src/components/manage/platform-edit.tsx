"use client";

import { toast } from "@/lib/api";
import type { Plan } from "@/lib/types";
import { formatRupees, subscriptionStates, type PlatformData, type Usage } from "@/lib/manage";
import { Modal, Notice } from "./shared";
import { Quotas } from "./subscription";
import { useMutation } from "./use-records";
import css from "./manage.module.css";

export type Edit =
  | {action:"plan"; item: Plan}
  | {action:"subscription"; item: Usage}
  | {action:"account"; item: PlatformData["users"][number]};

function PlanFields({plan}: {plan: Plan}) {
  return <>
    <label className="field">Plan name<input name="name" required defaultValue={plan.name} maxLength={100}/></label>
    <label className="field">Monthly price (LKR)<input name="price" type="number" min="0" required defaultValue={plan.price}/></label>
    <div className={css.grid}>
      <label className="field">Staff seats<input name="staff_limit" type="number" min="1" max="10000" required defaultValue={plan.staff_limit}/></label>
      <label className="field">Requests per month<input name="request_limit" type="number" min="1" max="10000000" required defaultValue={plan.request_limit}/></label>
    </div>
    <label className="field">Storage (GB)<input name="storage_limit" type="number" min="0.0625" step="0.0625" max="1024000" required
      defaultValue={plan.storage_limit / 2**30}/></label>
    <small>Changes apply to every workspace on this plan. Existing files and records are retained when usage exceeds a new limit.</small>
  </>;
}

function SubscriptionFields({item, plans}: {item: Usage; plans: Plan[]}) {
  const plan = plans.find(p => p.id === item.plan_id);
  return <>
    <strong>{item.name}</strong>
    {plan && <Quotas business={item} plan={plan}/>}
    <label className="field">Subscription plan<select name="plan_id" defaultValue={item.plan_id}>
      {plans.map(p => <option key={p.id} value={p.id}>{p.name} · {formatRupees(p.price)} / month</option>)}
    </select></label>
    <label className="field">Subscription status<select name="status" defaultValue={item.status}>
      {subscriptionStates.map(s => <option value={s} key={s}>
        {{pending:"Pending approval", trial:"Approved trial", active:"Active", suspended:"Suspended"}[s]}
      </option>)}
    </select></label>
    <small>Moving a workspace into trial starts a new trial period. Choose Active to confirm a paid subscription manually.</small>
  </>;
}

export function Editor({edit, plans, close, reload}: {edit: Edit; plans: Plan[]; close: () => void; reload: () => void}) {
  const {submit, error, busy} = useMutation();
  const label = edit.action === "account" ? edit.item.disabled ? "Enable account" : "Disable account" :
    edit.action === "plan" ? "Edit plan" : "Manage subscription";
  return <Modal title={label} onDismiss={close}>
    <form className={css.parts} onSubmit={async e => {
      e.preventDefault();
      const form = new FormData(e.currentTarget);
      form.set("id", edit.item.id);
      if (edit.action === "account") form.set("disabled", String(!edit.item.disabled));
      if (edit.action === "plan") form.set("storage_limit", String(Number(form.get("storage_limit")) * 2**30));
      if (await submit(edit.action, form)) {
        toast("Changes saved");
        close();
        reload();
      }
    }}>
      {edit.action === "plan" && <PlanFields plan={edit.item}/>}
      {edit.action === "subscription" && <SubscriptionFields item={edit.item} plans={plans}/>}
      {edit.action === "account" && <p>
        {edit.item.disabled ? "Restore sign-in access for " : "End all active sessions and disable sign-in for "}
        <strong>{edit.item.email}</strong>?
      </p>}
      <Notice error>{error}</Notice>
      <div className={css.actions}>
        <button type="button" className="btn" onClick={close}>Cancel</button>
        <button disabled={busy} className={edit.action === "account" && !edit.item.disabled ? "btn danger" : "btn primary"}>
          {edit.action === "account" ? label : "Save changes"}
        </button>
      </div>
    </form>
  </Modal>;
}

export function PlatformSettings({config, reload}: {config: PlatformData["config"]; reload: () => void}) {
  const {submit, error, busy} = useMutation();
  return <form className={css.card} onSubmit={async e => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    form.set("auto_approve", String(form.has("auto_approve")));
    if (await submit("configure", form)) {
      toast("Platform settings updated");
      reload();
    }
  }}>
    <h2>Registration & uploads</h2>
    <div className={css.grid}>
      <label className="field">Trial period (days)
        <input name="trial_days" type="number" required min="1" max="365" defaultValue={config.trial_days}/>
        <small>Applies to new trials.</small>
      </label>
      <label className="field">Maximum file size (MB)
        <input name="max_file_mb" type="number" required min="1" max={process.env.NEXT_PUBLIC_PILOT === "1" ? 3 : 25} defaultValue={config.max_file_mb}/>
        <small>{process.env.NEXT_PUBLIC_PILOT === "1" ? "Up to 3 MB in total per submission." : "Up to 25 MB per file."}</small>
      </label>
    </div>
    <label className={css.check}><input type="checkbox" name="auto_approve" defaultChecked={config.auto_approve}/>
      Automatically approve new businesses for a trial</label>
    <Notice error>{error}</Notice>
    <div className={css.actions}><button className="btn primary" disabled={busy}>Save changes</button></div>
  </form>;
}
