'use client'

import { useState } from 'react'
import { pilot } from './pilot'
import { GuestBookmark, OpenGuestLink } from './guest'
import Link from 'next/link'
import { ArrowLeft, ArrowRight, Calendar, Check, ChevronRight, CircleCheck, Clock, Eye, FileCheck2, LockKeyhole, MessageCircle, Palette } from 'lucide-react'
import { FinancialDocuments } from '@/components/finance/documents'
import type { Session } from '@/lib/types'
import type { ArtworkVersion, Status } from '@/lib/workflow'
import { Frame, Loading, Problem, whatsapp } from './portal'
import { dateLabel, PrintSummary, StatusTag, useRequest, type Controls } from './shared'
import { Production, ReviewActions, SendLink, UploadArtwork } from './actions'
import { Activity, Approvals, Brief } from './activity'
import { ManageJob } from './owner'
import { Viewer } from './viewer'
import styles from './detail.module.css'

const stage: Record<Status, number> = {
  new: 0, review: 0, awaiting_info: 0, quotation: 0, assigned: 1, designing: 1, pending: 2, changes: 1,
  approved: 3, production: 3, ready: 4, delivery: 4, completed: 5, cancelled: -1,
}

function Tracking({ controls }: { controls: Controls }) {
  const { request } = controls.data
  const step = stage[request.status]
  return <div className={styles.tracking}>
    <section className={styles.card}>
      <h2>Order progress</h2>
      {step >= 0 && <ol className={styles.steps}>
        {['Received','Design','Approval','Production',request.status === 'delivery' ? 'Delivery' : 'Ready','Completed'].map((label, index) =>
          <li key={label} data-active={step >= index}><span>{step >= index ? <Check size={13} /> : index + 1}</span>{label}</li>)}
      </ol>}
      <p>Updated {dateLabel(request.updated_at)}</p>
    </section>
    <section className={styles.card}>
      <h2 className={styles.withIcon}><LockKeyhole size={18} />Private order details</h2>
      <p>{pilot ? 'Open the private link you saved after submitting the request to review your artwork.' : 'Open the review link sent to your email to see files, leave feedback or approve artwork. This tracking page only shows progress.'}</p>
      <SendLink controls={controls} />
    </section>
  </div>
}

function Studio({ controls }: { controls: Controls }) {
  const { request, customer, designer_name, role } = controls.data
  if (!customer || !['owner','designer','production'].includes(role)) return null
  const whatsappMessage = 'Hello ' + customer.name + ', regarding ' + request.reference + ' (' + request.title +
    (pilot ? '), please check your bookmarked order page in the same browser or open your unused one-time link. Keep your access private. Our portal is ' :
      '), please check the private review link in your email. Our customer portal is ') +
    window.location.origin + '/p/' + controls.data.business.slug
  return <section className={styles.card}>
    <h2>Customer</h2>
    <div className={styles.customer}>
      <strong>{customer.name}</strong>
      {customer.company && <span>{customer.company}</span>}
      <a href={'mailto:' + customer.email}>{customer.email}</a>
      <a href={'tel:' + customer.phone}>{customer.phone}</a>
    </div>
    {customer.phone && <a className="btn" href={whatsapp(customer.phone, whatsappMessage)} target="_blank" rel="noreferrer">
      <MessageCircle size={17} />Message on WhatsApp</a>}
    {designer_name && <p>Designer · {designer_name}</p>}
  </section>
}

function SubmissionNote({ version }: { version: ArtworkVersion }) {
  return <section className={styles.card}>
    <div className={styles.byline}>
      <span>{version.designer_name.slice(0, 1).toUpperCase()}</span>
      <div><strong>{version.designer_name}</strong><small>Designer · Version {version.number}</small></div>
    </div>
    <p className={styles.pre}>{version.message || 'Artwork submitted for review.'}</p>
    <small>{dateLabel(version.created_at)}</small>
  </section>
}

function Job({ controls }: { controls: Controls }) {
  const { request, versions, role, events } = controls.data
  const [versionId, setVersionId] = useState<string>()
  const selected = versions.find(item => item.id === versionId) ?? versions[0]
  const past = selected !== versions[0]
  const customer = role === 'guest' || role === 'customer'
  const canApprove = customer && request.status === 'pending' && !past && selected
  const canUpload = role === 'designer' && ['assigned','designing','changes'].includes(request.status)
  const revision = request.status === 'changes' && events.findLast(item => ['revision', 'specs'].includes(item.kind))
  const needsInfo = request.status === 'awaiting_info' && events.findLast(item => item.kind === 'clarification')
  const notice = revision || needsInfo
  const canProduce = (role === 'owner' || role === 'production') && stage[request.status] >= 3
  const isTracking = role === 'tracking'

  return <div className={styles.job + (canApprove ? ' ' + styles.reviewing : '')}>
    {!controls.token && <Link href={role === 'production' ? '/app/production' : role === 'designer' ? '/app/assigned' : '/app/requests'} className={styles.back}>
      <ArrowLeft size={15} />{role === 'production' ? 'Production queue' : role === 'designer' ? 'My assignments' : 'Requests'}
    </Link>}
    <div className={styles.top}>
      <div>
        <div className={styles.meta}>
          <span>{request.reference}</span>
          {request.category && <><ChevronRight size={14} /><span>{request.category}</span></>}
          {request.due_date && <span><Calendar size={14} />Due {new Date(request.due_date).toLocaleDateString('en-GB', {
            day:'numeric', month:'short', year:'numeric', timeZone:'Asia/Colombo',
          })}</span>}
        </div>
        <h1>{request.title}</h1>
      </div>
      <StatusTag status={request.status} />
    </div>
    {pilot && role === 'guest' && <GuestBookmark />}
    {controls.error && <div role="alert" className={styles.warning}>{controls.error}</div>}
    {notice && <div className={styles.warning}>
      <strong>{revision ? 'Changes requested' : 'More information needed'}</strong>
      <p>{notice.message}</p>
      {needsInfo && customer && <span>Reply with a comment below.</span>}
    </div>}
    {isTracking ? <Tracking controls={controls} /> :
      <div className={styles.grid}>
        <div className={styles.focus}>
          {selected ? <>
            {past && <div className={styles.warning}>
              <span><Eye size={16} /> Viewing a previous version. Only the latest proof can be approved.</span>
              <button onClick={() => setVersionId(undefined)}>View latest<ArrowRight size={15} /></button>
            </div>}
            <Viewer versions={versions} selected={selected} select={version => setVersionId(version.id)} />
          </> : <Brief controls={controls} />}
        </div>
        <aside className={styles.rail}>
          {canUpload && <section className={styles.card}>
            <h2 className={styles.withIcon}><Palette size={18} />Design task</h2>
            <UploadArtwork controls={controls} />
            {request.status !== 'designing' && <button disabled={controls.busy} className="btn"
              onClick={() => controls.run('transition', { status:'designing' }, 'Design in progress')}>Start designing</button>}
          </section>}
          {canProduce && <Production controls={controls} />}
          {request.status === 'approved' && customer && <section className={styles.card}>
            <h2 className={styles.withIcon}><CircleCheck size={18} />Approved for production</h2>
            <p>Your approval for version {versions[0]?.number} has been recorded.</p>
          </section>}
          {role === 'owner' && !canProduce && <ManageJob controls={controls} />}
          {selected && <SubmissionNote version={selected} />}
          <section className={styles.card}>
            <h2 className={styles.withIcon}><FileCheck2 size={18} />Print specifications</h2>
            <PrintSummary specs={past ? selected.specs : request.specs} />
            {canApprove && <ReviewActions controls={controls} selected={selected} />}
          </section>
          {role === 'owner' && canProduce && <ManageJob controls={controls} />}
          <Studio controls={controls} />
          {!selected && customer && <section className={styles.card}>
            <h2 className={styles.withIcon}><Clock size={17} />Artwork</h2>
            <p>{request.status === 'cancelled' ? 'This request was cancelled.' : pilot ? 'Check this page for the first artwork proof.' : 'We’ll email you when the first proof is ready to review.'}</p>
          </section>}
          {(customer || role === 'owner') && <FinancialDocuments requestId={request.id} token={controls.token} />}
        </aside>
        <div className={styles.secondary}>
          <Approvals controls={controls} />
          {selected && role !== 'production' && <Brief controls={controls} />}
          <Activity controls={controls} />
        </div>
      </div>}
  </div>
}

function Detail({ id, token }: { id?: string; token?: string }) {
  const { controls, error } = useRequest(id, token)
  if (!controls) return error ? <Problem message={error} /> : <Loading />
  const { business } = controls.data
  const job = <Job controls={controls} />
  return token ? <Frame brand={{...business, logo_url: business.logo?.url}}>
    <main className={styles.public}>{job}</main>
  </Frame> : job
}

export function Track({ token }: { token: string }) {
  if (pilot && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token))
    return <OpenGuestLink token={token} />
  return <Detail key={token} token={token} />
}

export function RequestDetail({ id, session }: { id: string; session: Session }) {
  return <Detail key={session.user.id + id} id={id} />
}
