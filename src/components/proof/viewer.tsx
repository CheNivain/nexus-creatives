'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Columns2, Download, FileImage, FileText, ImageOff, Maximize2, Minimize2, Minus, Plus, Scan } from 'lucide-react'
import type { ArtworkVersion } from '@/lib/workflow'
import { PdfPage } from './pdf-page'
import styles from './viewer.module.css'

function Sheet({ version, zoom, compare }: {
  version: ArtworkVersion
  zoom: number
  compare: boolean
}) {
  const [failed, setFailed] = useState(false)
  const error = useCallback(() => setFailed(true), [])
  const { file } = version
  const pdf = file.mime === 'application/pdf'
  const drag = useRef<{x: number; y: number} | undefined>(undefined)
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const area = stage.current
    if (area) area.scrollTo((area.scrollWidth - area.clientWidth) / 2, (area.scrollHeight - area.clientHeight) / 2)
  }, [zoom, compare])

  return <div className={[styles.panel, pdf ? styles.pdf : ''].join(' ')}>
    <div ref={stage} className={styles.stage + (zoom > 100 ? ' ' + styles.zoomed : '')}
      onPointerDown={event => {
        if (zoom <= 100 || event.pointerType === 'touch' || (event.target as HTMLElement).closest('a,button')) return
        const area = event.currentTarget
        drag.current = { x: event.clientX + area.scrollLeft, y: event.clientY + area.scrollTop }
        area.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        if (!drag.current) return
        event.currentTarget.scrollTo(drag.current.x - event.clientX, drag.current.y - event.clientY)
      }}
      onLostPointerCapture={() => { drag.current = undefined }}>
      <div className={styles.art} style={{ width: zoom + '%', height: zoom + '%' }}>
        {failed ? <div className={styles.failed}>
          <ImageOff />
          <p>Preview unavailable. Refresh to renew file access.</p>
          <a href={file.url} download={file.name}>Download {file.name}</a>
        </div> : pdf
          ? <PdfPage url={file.url} label={file.name} onError={error} />
          : <img draggable={false} src={file.url} alt={file.name + ', version ' + version.number} onError={error} />}
      </div>
    </div>
    {compare && <span className={styles.badge}>Version {version.number}</span>}
  </div>
}

export function Viewer({ versions, selected, select }: {
  versions: ArtworkVersion[] // newest first
  selected: ArtworkVersion
  select: (version: ArtworkVersion) => void
}) {
  const [zoom, setZoom] = useState(100)
  const [comparing, setComparing] = useState(false)
  const [full, setFull] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const latest = versions[0]
  const other = selected.id === latest.id ? versions[1] : selected
  const shown = comparing && other ? [other, latest] : [selected]
  const { file } = selected

  useEffect(() => {
    if (!full) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const handleFullscreen = () => setFull(document.fullscreenElement === frame.current)
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFull(false)
    }
    document.addEventListener('fullscreenchange', handleFullscreen)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = before
      document.removeEventListener('fullscreenchange', handleFullscreen)
      document.removeEventListener('keydown', handleKey)
    }
  }, [full])

  function toggleFullscreen() {
    setFull(!full)
    // Keep the CSS overlay on devices that lack element fullscreen support.
    if (full && document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else if (!full && document.fullscreenEnabled) void frame.current?.requestFullscreen().catch(() => {})
  }

  return <section className={styles.viewer + (full ? ' ' + styles.full : '')} ref={frame} aria-label="Proof viewer">
    <div className={styles.toolbar}>
      <div className={styles.filename}><FileImage /><span title={file.name}>{file.name}</span></div>
      {versions.length > 1 && <>
        <button className={styles.compare} title="Compare versions" aria-pressed={comparing}
          onClick={() => { setZoom(100); setComparing(!comparing) }}>
          <Columns2 /><span>Compare</span>
        </button>
        <span className={styles.divider} />
      </>}
      <a href={file.url} download={file.name} title={'Download version ' + selected.number}><Download /></a>
      <button title={full ? 'Exit fullscreen' : 'Fullscreen'} onClick={toggleFullscreen}>{full ? <Minimize2 /> : <Maximize2 />}</button>
    </div>
    <div className={styles.board}>
      <div className={styles.boardInner + (comparing ? ' ' + styles.split : '')}>
        {shown.map(version => <Sheet key={version.file.url} version={version} zoom={zoom} compare={comparing} />)}
      </div>
      <div className={styles.zoom}>
        <button title="Zoom out" disabled={zoom <= 100} onClick={() => setZoom(zoom - 25)}><Minus /></button>
        <span className={styles.percent} aria-live="polite" style={{textAlign:'center'}}>{zoom}%</span>
        <button title="Zoom in" disabled={zoom >= 500} onClick={() => setZoom(zoom + 25)}><Plus /></button>
        <span className={styles.divider} />
        <button title="Fit to screen" onClick={() => setZoom(100)}><Scan /></button>
      </div>
    </div>
    <div className={styles.versions} role="group" aria-label="Artwork history">
      {versions.map((version, index) =>
        <button key={version.id} aria-pressed={version.id === selected.id}
          className={styles.version} onClick={() => {
            setZoom(100)
            if (!index) setComparing(false)
            select(version)
          }}>
          {version.file.mime === 'application/pdf' ? <FileText /> :
            <img src={version.file.url} loading="lazy" alt="" />}
          <span>Version {version.number}
            <small>{!index ? 'Latest' : new Date(version.created_at).toLocaleDateString('en-GB', { month: 'short', day: 'numeric' })}</small>
          </span>
        </button>)}
    </div>
  </section>
}
