'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { api, toast } from '@/lib/api'
import { STATUS_LABELS, type RequestDetail, type Status, type Specs } from '@/lib/workflow'
import styles from './detail.module.css'

export interface Controls {
  data: RequestDetail
  token?: string
  busy: boolean
  progress: number
  error: string
  run: (action: string, values: Record<string, unknown>, confirmation: string) => Promise<boolean>
}

export function useRequest(id?: string, token?: string) {
  const [data, setData] = useState<RequestDetail>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const inFlight = useRef(false)
  const refresh = useCallback(async () => {
    try {
      const detail = await api<RequestDetail>('workflow/detail', { id, token })
      setData(detail)
      setError('')
    } catch (reason) {
      setData(undefined)
      setError(reason instanceof Error ? reason.message : 'Check your link and try again.')
    }
  }, [id, token])

  useEffect(() => { void refresh() }, [refresh])

  async function run(action: string, values: Record<string, unknown>, confirmation: string) {
    if (!data || inFlight.current) return false
    inFlight.current = true
    setBusy(true)
    setProgress(0)
    setError('')
    try {
      await api('workflow/' + action, { ...values, id, token, revision: data.request.revision }, setProgress)
      await refresh()
      toast(confirmation)
      return true
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Something went wrong. Please try again.'
      toast(message, 'error')
      setError(message)
      return false
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }
  const controls: Controls | undefined = data && { data, token, busy, error, progress, run }
  return { controls, error }
}

export function dateLabel(value: string) {
  return new Date(value).toLocaleString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Colombo',
  })
}

export function StatusTag({ status }: { status: Status }) {
  return <span className={styles.status} data-status={status}>{STATUS_LABELS[status]}</span>
}

export function PrintSummary({ specs }: { specs: Specs }) {
  const { width, height, unit, material, colour, quantity, printing, fulfilment, address, instructions } = specs
  const dimensions = width || height ? [width || '—', height || '—'].join(' × ') + ' ' + unit : ''
  const rows = [
    ['Quantity', quantity.toLocaleString('en-LK')], ['Dimensions', dimensions],
    ['Material', material], ['Colours', colour], ['Printing', printing],
    ['Fulfilment', fulfilment === 'delivery' ? 'Delivery' : 'Collection'],
    ['Address', fulfilment === 'delivery' ? address : ''], ['Instructions', instructions],
  ]
  return <dl className={styles.specs}>
    {rows.map(([key, value]) => value && <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
  </dl>
}

export function Dialog({ heading, children, close, controls }: {
  heading: string
  children: ReactNode
  close: () => void
  controls: Controls
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => { element?.close() }
  }, [])
  return <dialog className={styles.dialog} ref={dialog} aria-labelledby="proof-dialog-heading" onCancel={event => {
    event.preventDefault()
    if (!controls.busy) close()
  }}>
    <div className={styles.dialogHead}>
      <h2 id="proof-dialog-heading">{heading}</h2>
      <button type="button" className="btn ghost sm" aria-label="Close dialog" onClick={close} disabled={controls.busy}><X size={18} /></button>
    </div>
    {children}
    {controls.error && <p role="alert">{controls.error}</p>}
  </dialog>
}

export function Finish({ close, controls, disabled, label, danger }: {
  close: () => void; controls: Controls; disabled?: boolean; label: string; danger?: boolean
}) {
  return <div className={styles.finish}>
    <button type="button" className="btn" onClick={close} disabled={controls.busy}>Cancel</button>
    <button type="submit" disabled={controls.busy || disabled} className={'btn ' + (danger ? 'danger' : 'primary')}>
      {controls.busy ? 'Saving…' : label}
    </button>
  </div>
}
