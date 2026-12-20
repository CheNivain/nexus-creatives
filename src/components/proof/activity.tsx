'use client'

import { useState } from 'react'
import { BadgeCheck, CircleDot, Download, FileImage, FileText, History, MessageSquare, MessageSquareMore, Send, UserRound } from 'lucide-react'
import { download, toast } from '@/lib/api'
import { formatBytes } from '@/lib/manage'
import type { Approval, RequestEvent } from '@/lib/workflow'
import { dateLabel, PrintSummary, type Controls } from './shared'
import styles from './detail.module.css'

export function Brief({ controls }: { controls: Controls }) {
  const { request, attachments } = controls.data
  return <section className={styles.card}>
    <h2>Project brief</h2>
    <p className={styles.pre}>{request.brief}</p>
    {attachments.length > 0 && <>
      <h3>Attachments</h3>
      <div className={styles.attachments}>
        {attachments.map(item => <a key={item.id} href={item.url} download={item.name} className={styles.fileBox}>
          {item.mime.startsWith('image/') ? <img alt="" src={item.url} /> : <FileText size={25} />}
          <div><strong>{item.name}</strong><small>{formatBytes(item.size)}</small></div>
          <Download size={17} />
        </a>)}
      </div>
    </>}
  </section>
}

export function Approvals({ controls }: { controls: Controls }) {
  const { approvals, versions, request } = controls.data
  const [busy, setBusy] = useState(false)

  async function save(approval: Approval, version: number) {
    setBusy(true)
    try {
      await download('workflow/approval-pdf', {
        id: request.id, token: controls.token, approval_id: approval.id,
      }, request.reference + '-approval-v' + version + '.pdf')
    } catch (reason) {
      toast(reason instanceof Error ? reason.message : 'Could not download the approval.', 'error')
    } finally { setBusy(false) }
  }
  if (!approvals.length) return null
  return <section className={styles.card}>
    <h2 className={styles.withIcon}><BadgeCheck size={19} />Approval history</h2>
    {approvals.map(approval => {
      const version = versions.find(item => item.id === approval.version_id)
      const current = version?.id === versions[0].id && ['approved','production','ready','delivery','completed'].includes(request.status)
      if (!version) return null
      return <div key={approval.id} className={styles.approval}>
        <div className={styles.approvalTop}>
          <div>
            <h3>Version {version.number} {current ? 'approved for production' : '· Historical approval'}</h3>
            <small>{approval.customer_name} · {dateLabel(approval.created_at)}</small>
          </div>
          <button className="btn sm" disabled={busy} onClick={() => save(approval, version.number)}>
            <Download size={15} />Download approval PDF
          </button>
        </div>
        <details>
          <summary>View approval record</summary>
          <p>{approval.statement}</p>
          <PrintSummary specs={approval.specs} />
          <div className={styles.digest}>
            <span>Approved by {approval.customer_name} ({approval.customer_email})</span>
            <span>File ID · {approval.file_id}</span><span>SHA-256 · {approval.checksum}</span>
          </div>
        </details>
      </div>
    })}
  </section>
}

const labels: Record<RequestEvent['kind'], string> = {
  status: 'Status', comment: 'Comment', revision: 'Changes requested', artwork: 'Artwork',
  approval: 'Approval', assignment: 'Assignment', specs: 'Specifications', clarification: 'Question',
  quote: 'Billing', created: 'Request', priority: 'Schedule',
}

export function Activity({ controls }: { controls: Controls }) {
  const { request, role, events } = controls.data
  const [message, setMessage] = useState('')
  const [comments, setComments] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const visible = comments ? events.filter(item => ['comment','revision','clarification'].includes(item.kind)) : events
  async function send() {
    if (!message.trim()) return
    if (await controls.run('comment', { message }, 'Comment posted')) setMessage('')
  }
  return <section className={styles.card}>
    <div className={styles.activityHead}>
      <h2 className={styles.withIcon}><History size={18} />Activity</h2>
      <div>
        <button aria-pressed={!comments} onClick={() => setComments(false)}>All</button>
        <button aria-pressed={comments} onClick={() => setComments(true)}>Comments</button>
      </div>
    </div>
    {!visible.length && <p>No {comments ? 'comments' : 'updates'} yet.</p>}
    {visible.length > 5 && <button className={styles.history} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Show recent updates' : 'Show ' + (visible.length - 5) + ' earlier updates'}
    </button>}
    <ol className={styles.timeline}>
      {(expanded ? visible : visible.slice(-5)).map(item => {
        const Icon = item.kind === 'revision' ? MessageSquareMore : item.kind === 'approval' ? BadgeCheck :
          item.kind === 'artwork' ? FileImage : item.kind === 'assignment' ? UserRound :
          ['comment', 'clarification'].includes(item.kind) ? MessageSquare : CircleDot
        return <li key={item.id} data-event={item.kind}>
          <span><Icon size={15} /></span>
          <div>
            <div className={styles.event}>
              <strong>{item.actor_name}</strong><span>{labels[item.kind]}</span>
              <time dateTime={item.created_at}>{dateLabel(item.created_at)}</time>
            </div>
            <p className={styles.pre}>{item.message}</p>
          </div>
        </li>
      })}
    </ol>
    {role !== 'production' && request.status !== 'cancelled' && <form className={styles.comment}
      onSubmit={event => { event.preventDefault(); void send() }}>
      <textarea required rows={2} maxLength={4000} placeholder="Write a comment…" aria-label="Comment"
        value={message} onChange={event => setMessage(event.target.value)} />
      <div>
        <small>Visible to the customer and studio.</small>
        <button className="btn sm" disabled={!message.trim() || controls.busy}><Send size={14} />Post comment</button>
      </div>
    </form>}
  </section>
}
