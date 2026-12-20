'use client'

import { useState } from 'react'
import { ApprovalPin, pilot, validPin } from './pilot'
import { Check, CircleCheck, Download, FileCheck2, LockKeyhole, MessageCircleMore, PackageCheck, Printer, Send, Truck, UploadCloud } from 'lucide-react'
import { APPROVAL_STATEMENT, type ArtworkVersion, type Status } from '@/lib/workflow'
import { Upload } from '@/components/ui/upload'
import { Dialog, Finish, PrintSummary, type Controls } from './shared'
import styles from './detail.module.css'

export function ReviewActions({ controls, selected }: { controls: Controls; selected: ArtworkVersion }) {
  const [mode, setMode] = useState<'approve' | 'revise'>()
  const [feedback, setFeedback] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [pin, setPin] = useState('')
  const needsPin = pilot && controls.data.role === 'guest'
  const close = () => { setMode(undefined); setConfirmed(false); setPin('') }
  const approving = mode === 'approve'
  async function submit() {
    if (!mode || (approving && needsPin && !validPin(pin))) return
    const payload = approving ? { statement: APPROVAL_STATEMENT, ...(needsPin && { pin }) } : { message: feedback.trim() }
    if (await controls.run(mode, { version_id: selected.id, ...payload },
      approving ? 'Artwork approved for production' : 'Changes requested')) close()
  }
  return <>
    <div className={styles.reviewActions}>
      <button className="btn" onClick={() => setMode('revise')} disabled={controls.busy}>
        <MessageCircleMore size={17} />Request changes
      </button>
      <button className="btn primary" aria-label="Approve for production" onClick={() => setMode('approve')} disabled={controls.busy}>
        <CircleCheck size={17} /><span>Approve<span className={styles.extended}> for production</span></span>
      </button>
    </div>
    {mode && <Dialog heading={approving ? 'Approve for production' : 'Request changes'} close={close} controls={controls}>
      <form method="post" onSubmit={event => { event.preventDefault(); void submit() }}>
        <div className={styles.fileBox}><FileCheck2 size={20} />
          <div><strong>Version {selected.number}</strong><small>{selected.file.name}</small></div>
        </div>
        {approving ? <>
          <PrintSummary specs={selected.specs} />
          <p>Review these details carefully. Your approval authorizes printing this exact file.</p>
          {needsPin && <ApprovalPin value={pin} onChange={setPin} />}
          <label className={styles.confirm}>
            <input type="checkbox" required checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
            {APPROVAL_STATEMENT}
          </label>
        </> : <label className="field">Feedback
          <textarea value={feedback} onChange={event => setFeedback(event.target.value)}
            required maxLength={2000} rows={5} placeholder="Describe the changes you’d like the designer to make." />
        </label>}
        <Finish controls={controls} close={close} disabled={approving ? !confirmed || (needsPin && !validPin(pin)) : !feedback.trim()}
          label={approving ? 'Confirm approval' : 'Send feedback'} />
      </form>
    </Dialog>}
  </>
}

export function UploadArtwork({ controls }: { controls: Controls }) {
  const [open, setOpen] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [message, setMessage] = useState('')
  const close = () => setOpen(false)
  const number = (controls.data.versions[0]?.number ?? 0) + 1
  async function submit() {
    if (!files.length) return
    if (await controls.run('artwork', { file: files[0], message }, 'Version ' + number + ' sent for review')) {
      setFiles([])
      setMessage('')
      close()
    }
  }

  return <>
    <button type="button" className="btn primary" disabled={controls.busy} onClick={() => setOpen(true)}>
      <UploadCloud size={17} />Upload artwork
    </button>
    {open && <Dialog heading={'Upload version ' + number} controls={controls} close={close}>
      <form method="post" onSubmit={event => { event.preventDefault(); void submit() }}>
        <p>{pilot ? 'The customer can review this proof on their order page. Let them know it’s ready.' : 'The customer will receive an email inviting them to review this file.'}</p>
        <Upload files={files} onChange={setFiles} multiple={false} />
        <label className="field">Designer message
          <textarea value={message} onChange={event => setMessage(event.target.value)} rows={3} maxLength={2000}
            placeholder="Describe your design or the changes in this version." />
        </label>
        {controls.busy && <progress value={controls.progress} max={100} aria-label="Upload progress" />}
        <Finish controls={controls} close={close} disabled={!files.length} label="Send for review" />
      </form>
    </Dialog>}
  </>
}

export function Production({ controls }: { controls: Controls }) {
  const { request, versions, approvals } = controls.data
  const { status, specs } = request
  const latest = versions[0]
  if (!latest || latest.file.id !== approvals[0]?.file_id || latest.file.checksum !== approvals[0].checksum) return null
  const delivery = specs.fulfilment === 'delivery'
  const next: Status | undefined = status === 'approved' ? 'production' :
    status === 'production' ? (delivery ? 'delivery' : 'ready') :
    ['ready', 'delivery'].includes(status) ? 'completed' : undefined
  const [Icon, label] = next === 'production' ? [Printer, 'Start production'] as const :
    next === 'ready' ? [PackageCheck, 'Mark ready for collection'] as const :
    next === 'delivery' ? [Truck, 'Mark out for delivery'] as const : [Check, 'Complete order'] as const

  return <section className={styles.card}>
    <h2 className={styles.withIcon}><LockKeyhole size={16} />Approved artwork</h2>
    <p>Print only version {latest.number}. Its file and specifications match the approval record.</p>
    <a className="btn" download={latest.file.name} href={latest.file.url}><Download size={16} />Download approved file</a>
    {next && <button disabled={controls.busy} className="btn primary"
      onClick={() => controls.run('transition', { status: next }, 'Production status updated')}>
      <Icon size={17} />{label}
    </button>}
  </section>
}

export function SendLink({ controls }: { controls: Controls }) {
  const [sent, setSent] = useState(false)
  if (pilot) return null
  return <button className="btn" disabled={sent || controls.busy} onClick={async () => {
    if (await controls.run('wake', {}, 'Review link emailed to customer')) setSent(true)
  }}>
    {sent ? <><Check size={16} />Email sent</> : <><Send size={16} />Email a new review link</>}
  </button>
}
