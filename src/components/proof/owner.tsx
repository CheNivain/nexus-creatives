'use client'

import { useState } from 'react'
import { pilot } from './pilot'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { CalendarDays, FilePenLine, FileText, MessageSquare, ReceiptText, ShieldOff, UserPlus } from 'lucide-react'
import { specsSchema, type Submission } from '@/lib/workflow'
import { toast } from '@/lib/api'
import { Specifications } from './submission'
import { SendLink } from './actions'
import { Dialog, Finish, type Controls } from './shared'
import styles from './detail.module.css'

const actions = {
  priority: 'Priority and deadline',
  specs: 'Edit print specifications',
  clarification: 'Ask for clarification',
  revoke: 'Revoke guest access',
  cancel: 'Cancel request',
}
type Edit = keyof typeof actions

function EditForm({ controls, mode, close }: { controls: Controls; mode: Edit; close: () => void }) {
  const { request } = controls.data
  const [message, setMessage] = useState('')
  const [priority, setPriority] = useState(request.priority)
  const [date, setDate] = useState(request.due_date?.slice(0, 10) ?? '')
  const form = useForm<Submission>({ defaultValues: { specs: request.specs } })
  async function submit() {
    const actions = {
      priority: () => controls.run('priority', { priority, due_date: date }, 'Schedule updated'),
      clarification: () => controls.run('transition', { status: 'awaiting_info', message }, 'Question sent'),
      revoke: () => controls.run('revoke', {}, 'Guest links revoked'),
      cancel: () => controls.run('transition', { status: 'cancelled' }, 'Request cancelled'),
      specs: () => {
        const result = specsSchema.safeParse(form.getValues('specs'))
        if (!result.success) {
          toast(result.error.issues[0].message, 'error')
          return false
        }
        return controls.run('specs', { specs: result.data }, 'Specifications updated')
      },
    }
    if (await actions[mode]()) close()
  }
  const dangerous = mode === 'revoke' || mode === 'cancel'
  return <Dialog heading={actions[mode]} close={close} controls={controls}>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      {mode === 'priority' && <>
        <label className="field">Priority
          <select value={priority} onChange={event => setPriority(event.target.value as typeof priority)}>
            <option value="low">Low</option>
            <option value="normal">Normal</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
        </label>
        <label className="field">Deadline
          <input type="date" value={date} onChange={event => setDate(event.target.value)} />
        </label>
      </>}
      {mode === 'specs' && <>
        {['pending', 'approved'].includes(request.status) && <p className={styles.warning}>
          Changing these details requires a new artwork version and a fresh approval before production.
        </p>}
        <Specifications form={form} />
      </>}
      {mode === 'clarification' && <label className="field">Question for the customer
        <textarea required value={message} onChange={event => setMessage(event.target.value)} rows={4} maxLength={4000} />
      </label>}
      {mode === 'revoke' && <p>All current tracking and review links for {request.reference} will stop working. {pilot ? 'This permanently ends access, including the active browser session. You cannot issue a replacement link.' : 'You can send a new link by email later.'}</p>}
      {mode === 'cancel' && <p>Cancel {request.reference}{!pilot && ' and notify the customer'}? You won’t be able to reopen this request.</p>}
      <Finish controls={controls} close={close} danger={dangerous} disabled={mode === 'clarification' && !message.trim()}
        label={dangerous ? actions[mode] : mode === 'clarification' ? 'Send question' : 'Save changes'} />
    </form>
  </Dialog>
}

export function ManageJob({ controls }: { controls: Controls }) {
  const { request, designers } = controls.data
  const { status } = request
  const [designer, setDesigner] = useState(request.designer_id ?? '')
  const [mode, setMode] = useState<Edit>()
  const editable = !['production', 'ready', 'delivery', 'completed', 'cancelled'].includes(status)
  const canAssign = editable && !['approved', 'pending'].includes(status)

  return <section className={styles.card}>
    <h2>Manage request</h2>
    {canAssign && (designers.length ? <form className={styles.manage} onSubmit={event => {
      event.preventDefault()
      void controls.run('assign', { designer_id: designer }, 'Designer assigned')
    }}>
      <label className="field">Designer
        <select required value={designer} onChange={event => setDesigner(event.target.value)}>
          <option value="" disabled>Choose a designer</option>
          {designers.map(person => <option value={person.id} key={person.id}>{person.name}</option>)}
        </select>
      </label>
      <button className="btn primary" type="submit" disabled={!designer || controls.busy || (request.designer_id === designer && ['assigned','designing','changes'].includes(status))}>
        <UserPlus size={16} />{request.designer_id ? 'Reassign designer' : 'Assign designer'}
      </button>
    </form> : <Link className="btn primary" href="/app/team"><UserPlus size={16} />Invite a designer</Link>)}
    {['new', 'awaiting_info'].includes(status) && <button className="btn" disabled={controls.busy}
      onClick={() => controls.run('transition', { status: 'review' }, 'Request under review')}>
      {status === 'new' ? 'Start review' : 'Resume review'}
    </button>}
    {['review', 'assigned', 'quotation'].includes(status) &&
      <button className="btn" onClick={() => setMode('clarification')}><MessageSquare size={16} />Ask for clarification</button>}
    <div className={styles.managementList}>
      {!['completed', 'cancelled'].includes(status) && <button onClick={() => setMode('priority')}>
        <CalendarDays />Priority and deadline</button>}
      {editable && <button onClick={() => setMode('specs')}><FilePenLine />Edit print specifications</button>}
      {status !== 'cancelled' && <>
        <Link href={'/app/quotations?request=' + request.id}><FileText />Create quotation</Link>
        <Link href={'/app/invoices?request=' + request.id}><ReceiptText />Create invoice</Link>
      </>}
    </div>
    <details className={styles.more}>
      <summary>Guest access and more</summary>
      <SendLink controls={controls} />
      <button className="btn" onClick={() => setMode('revoke')}><ShieldOff size={16} />Revoke guest access</button>
      {editable && <button className="btn danger" onClick={() => setMode('cancel')}>Cancel request</button>}
    </details>
    {mode && <EditForm mode={mode} controls={controls} close={() => setMode(undefined)} />}
  </section>
}
