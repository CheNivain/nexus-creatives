'use client'

import { useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react'
import styles from './viewer.module.css'

/** Render the artwork locally without sharing a signed URL with a document viewer service. */
async function loadDocument(url: string) {
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()
  return pdf.getDocument({ url, useWorkerFetch: false })
}

export function PdfPage({ url, label, onError }: {
  url: string
  label: string
  onError: () => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [document, setDocument] = useState<PDFDocumentProxy>()
  const [page, setPage] = useState(1)
  const [rendered, setRendered] = useState(0)

  useEffect(() => {
    let closed = false
    const task = loadDocument(url)
    task.then(loader => loader.promise).then(pdf => {
      if (!closed) setDocument(pdf)
    }).catch(() => { if (!closed) onError() })
    return () => {
      closed = true
      void task.then(loader => loader.destroy()).catch(() => {})
    }
  }, [url, onError])

  useEffect(() => {
    const element = canvas.current
    if (!document || !element) return
    let cancelled = false
    let cancelRender: (() => void) | undefined
    document.getPage(page).then(sheet => {
      if (cancelled) return
      const natural = sheet.getViewport({ scale: 1 })
      // Bound canvas memory even for very large print dimensions.
      const viewport = sheet.getViewport({ scale: 2400 / Math.max(natural.width, natural.height) })
      element.width = Math.ceil(viewport.width)
      element.height = Math.ceil(viewport.height)
      const task = sheet.render({ canvas: element, viewport })
      cancelRender = () => task.cancel()
      return task.promise.then(() => { if (!cancelled) setRendered(page) })
    }).catch(() => { if (!cancelled) onError() })
    return () => {
      cancelled = true
      cancelRender?.()
    }
  }, [document, page, onError])

  return <>
    <canvas aria-label={label + ', page ' + page} role="img" ref={canvas} hidden={rendered !== page} />
    {rendered !== page && <LoaderCircle className="animate-spin" aria-label="Rendering page" />}
    {document && document.numPages > 1 && <div className={styles.pages}>
      <button title="Previous page" disabled={page === 1} onClick={() => setPage(page - 1)}><ChevronLeft /></button>
      <span aria-live="polite">{page} / {document.numPages}</span>
      <button title="Next page" disabled={page === document.numPages} onClick={() => setPage(page + 1)}><ChevronRight /></button>
    </div>}
  </>
}
