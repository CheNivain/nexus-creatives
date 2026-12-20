"use client";

import { useState } from "react";
import { BadgeCheck, UserPlus } from "lucide-react";
import { toast } from "@/lib/api";
import type { Session } from "@/lib/types";
import { staffRoles, type TeamData, type StaffRole } from "@/lib/manage";
import { Modal, Notice, PageTitle, Waiting, Directory, dateLabel } from "./shared";
import { useRecords, useMutation } from "./use-records";
import css from "./manage.module.css";

type Selection = {action: "invite"} |
  {action: "member"; row: TeamData["members"][number]} |
  {action: "revoke"; row: TeamData["invitations"][number]};
const roleNames = {owner:"Administrator", designer:"Designer", production:"Production staff"};

export function Team({session}: {session: Session}) {
  const {records, reload, error} = useRecords<TeamData>("team");
  const [selection, select] = useState<Selection | null>(null);

  return (
    <section className={css.workspace}>
      <PageTitle title="Team members">
        <button className="btn primary" onClick={() => select({action:"invite"})}><UserPlus size={16}/>Invite member</button>
      </PageTitle>
      {records ? <>
        <Directory
          records={records.members}
          fields={[
            {label:"Member", render:r => <><strong>{r.name}</strong><small>{r.email}</small></>, order:r => r.name},
            {label:"Role", render:r => roleNames[r.role], order:r => r.role},
            {label:"Joined", render:r => dateLabel(r.created_at), order:r => r.created_at},
            {label:"Access", render:r => r.id === session.user.id ? <span className="badge">You</span> :
              <button className="btn sm" onClick={() => select({action:"member", row:r})}>Manage</button>}
          ]}
          filter={r => [r.name,r.email,roleNames[r.role]].join(" ")}
          empty="Invite the people you work with."
          placeholder="Search by name, email or role"
        />
        {records.invitations.length > 0 && <>
          <h2>Pending invitations</h2>
          <Directory records={records.invitations} fields={[
            {label:"Email", render:r => r.email, order:r => r.email},
            {label:"Role", render:r => roleNames[r.role], order:r => r.role},
            {label:"Expires", render:r => dateLabel(r.expires_at,true), order:r => r.expires_at},
            {label:"Access", render:r => <button className="btn sm" onClick={() => select({action:"revoke",row:r})}>Revoke</button>}
          ]} filter={r => r.email} empty="No pending invitations." placeholder="Search invitations"/>
        </>}
      </> : <Waiting error={error}/>}
      {selection && <TeamDialog selection={selection} close={() => select(null)} reload={reload}/>}
    </section>
  );
}

function TeamDialog({selection, close, reload}: {selection: Selection; close: () => void; reload: () => void}) {
  const {busy, submit, error} = useMutation();
  const [role, setRole] = useState<StaffRole | "remove">(selection.action === "member" ? selection.row.role : "designer");
  const title = {invite:"Invite member", member:"Manage access", revoke:"Revoke invitation"}[selection.action];
  return <Modal title={title} onDismiss={close}>
    <form className={css.parts} onSubmit={async e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      if (selection.action !== "invite") data.set("id", selection.row.id);
      if (await submit(selection.action, data)) {
        toast({invite:"Invitation sent", member:"Access updated", revoke:"Invitation revoked"}[selection.action]);
        close();
        reload();
      }
    }}>
      {selection.action === "invite" ?
        <label className="field">Email address<input required type="email" name="email" autoComplete="off"/></label>
        : <strong>{selection.row.email}</strong>}
      {selection.action !== "revoke" ?
        <label className="field">Role<select name="role" value={role} onChange={e => setRole(e.target.value as typeof role)}>
          {staffRoles.map(key => <option key={key} value={key}>{roleNames[key]}</option>)}
          {selection.action === "member" && <option value="remove">Remove from workspace</option>}
        </select></label> : <p>The invitation will no longer work.</p>}
      {selection.action === "invite" && <small>The invitation expires in three days and reserves a staff seat.</small>}
      {selection.action !== "revoke" && role === "owner" && <Notice>Administrators have full access to this workspace, including team and billing records.</Notice>}
      {role === "remove" && <Notice error>Saving will remove this account’s access to the workspace.</Notice>}
      <Notice error>{error}</Notice>
      <div className={css.actions}>
        <button className="btn" type="button" onClick={close}>Cancel</button>
        <button disabled={busy} className={role === "remove" || selection.action === "revoke" ? "btn danger" : "btn primary"}>
          {selection.action === "invite" ? "Send invitation" : selection.action === "revoke" ? "Revoke invitation" : role === "remove" ? "Remove access" : "Save changes"}
        </button>
      </div>
    </form>
  </Modal>;
}

export function AcceptInvite({session, token}: {session: Session; token: string}) {
  const {busy, submit, error} = useMutation();
  return <section className={css.accept}>
    <div className={css.card}>
      <BadgeCheck size={34} color="var(--primary)"/>
      <h1>Join your team</h1>
      <p>Accept your invitation using the account <strong>{session.user.email}</strong>.</p>
      <Notice error>{error}</Notice>
      <button className="btn primary" disabled={busy} onClick={async () => {
        if (await submit("accept", {token})) window.location.assign("/app");
      }}>Accept invitation</button>
    </div>
  </section>;
}
