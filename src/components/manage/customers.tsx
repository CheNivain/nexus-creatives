"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "@/lib/api";
import type { Session } from "@/lib/types";
import type { Contact } from "@/lib/manage";
import { Directory, PageTitle, Notice, Waiting, Modal, dateLabel } from "./shared";
import { useMutation, useRecords } from "./use-records";
import css from "./manage.module.css";

export function Customers({session}: {session: Session}) {
  const {records,reload,error} = useRecords<Contact[]>("customers");
  const [selection, select] = useState<Contact | "new" | null>(null);
  return <section className={css.workspace}>
    <PageTitle title="Customers">
      <button className="btn primary" onClick={() => select("new")}><Plus size={16}/>Add customer</button>
    </PageTitle>
    {records ? <Directory
      records={records}
      fields={[
        {label:"Customer", render:r => <><strong>{r.name}</strong><small>{r.email}</small></>, order:r => r.name},
        {label:"Company", render:r => r.company || "—", order:r => r.company},
        {label:"Mobile", render:r => r.phone ? <a href={"tel:" + r.phone}>{r.phone}</a> : "—"},
        {label:"Requests", render:r => r.orders, order:r => r.orders},
        {label:"Last request", render:r => dateLabel(r.last_order), order:r => r.last_order || ""},
        {label:"Details", render:r => <button className="btn sm" onClick={() => select(r)}>Edit</button>}
      ]}
      filter={r => [r.name,r.email,r.company,r.phone].join(" ")}
      placeholder="Search customers"
      empty={`New customers appear here when they place their first request with ${session.business?.name}.`}
    /> : <Waiting error={error}/>}
    {selection && <CustomerDialog contact={selection === "new" ? undefined : selection}
      close={() => select(null)} reload={reload}/>}
  </section>;
}

function CustomerDialog({contact, close, reload}: {contact?: Contact; close: () => void; reload: () => void}) {
  const {submit,error,busy} = useMutation();
  return <Modal title={contact ? "Edit customer" : "Add customer"} onDismiss={close}>
    <form className={css.parts} onSubmit={async e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget);
      if (contact) data.set("id", contact.id);
      if (await submit("customer", data)) {
        toast(contact ? "Customer updated" : "Customer added");
        close();
        reload();
      }
    }}>
      <label className="field">Name<input name="name" required maxLength={120} defaultValue={contact?.name}/></label>
      <label className="field">Email address
        <input name="email" type="email" required readOnly={!!contact} defaultValue={contact?.email}/>
        {contact && <small>The verified email address links this customer to their order history.</small>}
      </label>
      <label className="field">Company<input name="company" maxLength={160} defaultValue={contact?.company}/></label>
      <label className="field">Mobile number<input name="phone" type="tel" maxLength={28} defaultValue={contact?.phone}/></label>
      <Notice error>{error}</Notice>
      <div className={css.actions}>
        <button className="btn" type="button" onClick={close}>Cancel</button>
        <button className="btn primary" disabled={busy}>Save customer</button>
      </div>
    </form>
  </Modal>;
}
