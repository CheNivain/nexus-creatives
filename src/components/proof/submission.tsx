'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { GuestReceipt } from './guest'
import { pilot } from './pilot'
import { useForm, useWatch, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight, Check, CheckCircle2, Copy, FileImage, LockKeyhole, PenTool } from 'lucide-react'
import { Upload } from '@/components/ui/upload'
import { api, toast } from '@/lib/api'
import type { Business, Session } from '@/lib/types'
import { submissionSchema, type Submission } from '@/lib/workflow'
import { Frame, Loading, Problem, useBrand } from './portal'
import styles from './submission.module.css'
import portal from './portal.module.css'

type Receipt = { id: string; reference: string; token: string | null }

function Confirmed({ receipt, email }: { receipt: Receipt; email: string }) {
  const [copied, setCopied] = useState(false)
  if (pilot && receipt.token) return <GuestReceipt secret={receipt.token} reference={receipt.reference} />
  const path = receipt.token ? '/track/' + receipt.token : '/app/requests/' + receipt.id
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.origin + path)
      setCopied(true)
    } catch {
      toast('Press and hold Track request to copy the link.', 'error')
    }
  }
  return <main className={styles.confirmation}>
    <CheckCircle2 size={42} />
    <h1>Request received</h1>
    <strong>{receipt.reference}</strong>
    <p>Keep this reference for your records. We’ll send updates and a private review link to <b>{email}</b>.</p>
    <div>
      <Link href={path} className={'btn primary ' + portal.brandButton}>Track request<ArrowRight size={17} /></Link>
      {receipt.token && <button className="btn" onClick={copy}>{copied ? <Check size={16} /> : <Copy size={16} />}
        {copied ? 'Link copied' : 'Copy tracking link'}</button>}
    </div>
    <small><LockKeyhole size={14} />Keep your tracking link private.</small>
  </main>
}

function optionalNumber(value: string) { return value ? Number(value) : undefined }

export function Specifications({ form }: { form: UseFormReturn<Submission> }) {
  const { register, control, formState: { errors } } = form
  const fulfilment = useWatch({ control, name: 'specs.fulfilment' })
  return <div className={styles.fields}>
    <div className={styles.sizes}>
      <label className="field">Width
        <input type="number" min="0.001" step="any" max="1000000" placeholder="90" {...register('specs.width', { setValueAs: optionalNumber })} />
      </label>
      <label className="field">Height
        <input type="number" min="0.001" step="any" max="1000000" placeholder="50" {...register('specs.height', { setValueAs: optionalNumber })} />
      </label>
      <label className="field">Unit
        <select {...register('specs.unit')}><option>mm</option><option>cm</option><option>in</option></select>
      </label>
    </div>
    <label className="field">Quantity *
      <input type="number" required min="1" step="1" max={100000000} {...register('specs.quantity', { valueAsNumber: true })} />
    </label>
    <label className="field">Material
      <input maxLength={1000} placeholder="350 gsm matte card" {...register('specs.material')} />
    </label>
    <label className="field">Colours
      <input maxLength={1000} placeholder="Full colour, CMYK" {...register('specs.colour')} />
    </label>
    <label className="field">Print specifications
      <input maxLength={1000} placeholder="Double-sided, rounded corners" {...register('specs.printing')} />
    </label>
    <label className="field">Fulfilment
      <select {...register('specs.fulfilment')}>
        <option value="collection">Collection</option>
        <option value="delivery">Delivery</option>
      </select>
    </label>
    {fulfilment === 'delivery' && <label className="field">Delivery address *
      <input maxLength={1000} required {...register('specs.address', { shouldUnregister: true })} />
      {errors.specs?.address && <span role="alert">{errors.specs.address.message}</span>}
    </label>}
    <label className={'field ' + styles.wide}>Additional instructions
      <textarea rows={2} maxLength={1000} {...register('specs.instructions')} />
    </label>
  </div>
}

function SubmissionForm({ business, session, preview }: { business: Business; session?: Session; preview?: boolean }) {
  const router = useRouter()
  const params = useSearchParams()
  const staff = !pilot && session?.role === 'owner'
  const customer = !pilot && session?.role === 'customer' ? session.user : undefined
  const [files, setFiles] = useState<File[]>([])
  const [receipt, setReceipt] = useState<Receipt>()
  const [error, setError] = useState('')
  const [progress, setProgress] = useState(0)
  const form = useForm<Submission>({
    resolver: zodResolver(submissionSchema),
    defaultValues: {
      business_id: business.id, name: customer?.name, email: customer?.email, mobile: customer?.phone,
      specs: {
        kind: params.get('kind') === 'artwork' ? 'artwork' : 'design',
        quantity: 1, unit: 'mm', fulfilment: 'collection',
      },
    },
  })
  const { register, control, handleSubmit, formState: { errors, isSubmitting } } = form
  const artwork = useWatch({ control, name: 'specs.kind' }) === 'artwork'
  const back = staff ? '/app/requests' : '/p/' + business.slug

  async function submit(value: Submission) {
    if (artwork && !files.length) {
      setError('Please attach your artwork before submitting.')
      document.getElementById('attachments')?.scrollIntoView({ block: 'center' })
      return
    }
    if (files.length > 10) { setError('Choose up to 10 files.'); return }
    setError('')
    setProgress(0)
    try {
      const result = await api<Receipt>('workflow/submit', { ...value, files, staff }, setProgress)
      if (staff) {
        toast('Created request ' + result.reference)
        router.replace('/app/requests/' + result.id)
      }
      setReceipt(result)
      window.scrollTo(0, 0)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to submit. Check the form and try again.')
    }
  }
  if (receipt) return staff ? <Loading /> : <Confirmed receipt={receipt} email={form.getValues('email')} />

  return <div className={styles.container + (session ? '' : ' ' + styles.external)}>
    <Link className={styles.back} href={back}><ArrowLeft size={15} />{staff ? 'All requests' : business.name}</Link>
    {preview && <section className="panel stack" role="status">
      <strong>Staff preview</strong>
      <p>You’re signed in to a shop. Share the portal with the customer so they can place the order and keep their private link. To test it yourself, use a separate signed-out browser.</p>
      <Link className="link" href="/app">Back to workspace</Link>
    </section>}
    <h1>{staff ? 'New request' : 'Tell us about your project'}</h1>
    <p>{pilot
      ? 'You’ll get a private, one-time link to review this order. No account required.'
      : staff ? 'Submit a print request on behalf of a customer.' : 'We’ll review your brief and confirm the details by email.'} Fields marked * are required.</p>
    <form method="post" className={styles.form} onSubmit={handleSubmit(submit, () => setError('Check the highlighted fields before continuing.'))}>
      <fieldset disabled={isSubmitting || preview}>
        <section>
          <h2>Project details</h2>
          <div className={styles.options}>
            <label><input type="radio" value="artwork" {...register('specs.kind')} /><FileImage size={18} />I already have artwork</label>
            <label><input type="radio" value="design" {...register('specs.kind')} /><PenTool size={18} />I need a design created</label>
          </div>
          <div className={styles.fields}>
            <label className="field">Project name *
              <input required maxLength={200} {...register('title')} placeholder="Summer menu cards" />
              {errors.title && <span role="alert">Enter a project name</span>}
            </label>
            <label className="field">Product or service *
              <select required {...register('category')} defaultValue="">
                <option disabled value="">Select a service</option>
                {business.services.map(item => <option key={item}>{item}</option>)}
              </select>
            </label>
            <label className={'field ' + styles.wide}>{artwork ? 'Printing brief *' : 'Design brief *'}
              <textarea required maxLength={6000} rows={4} {...register('brief')}
                placeholder={artwork ? 'Tell us what to print and whether you need any adjustments.' : 'Describe your audience, preferred style and the text to include.'} />
              {errors.brief && <span role="alert">Enter a brief</span>}
            </label>
            <div id="attachments" className={styles.wide}>
              <p>{artwork ? 'Artwork and supporting files *' : 'Reference images and supporting files'}</p>
              <Upload files={files} onChange={setFiles} multiple />
              {artwork && !files.length && error && <small role="alert">Attach at least one artwork file.</small>}
            </div>
          </div>
        </section>
        <section>
          <h2>Print specifications</h2>
          <Specifications form={form} />
          <label className="field">Expected completion date
            <input type="date" min={new Date().toLocaleDateString('sv-SE', { timeZone:'Asia/Colombo' })}
              {...register('due_date', { setValueAs: value => value || undefined })} />
          </label>
        </section>
        <section>
          <h2>{staff ? 'Customer details' : 'Your contact details'}</h2>
          <div className={styles.fields}>
            <label className="field">Full name *
              <input required maxLength={120} autoComplete="name" {...register('name')} />
              {errors.name && <span role="alert">Enter a full name</span>}
            </label>
            <label className="field">Email address *
              <input required maxLength={255} type="email" autoComplete="email" {...register('email')} />
              {errors.email && <span role="alert">Enter a valid email address</span>}
            </label>
            <label className="field">Mobile number *
              <input required maxLength={24} autoComplete="tel" type="tel" placeholder="+94 77 123 4567" {...register('mobile')} />
              {errors.mobile && <span role="alert">{errors.mobile.message}</span>}
            </label>
            <label className="field">Company
              <input maxLength={160} autoComplete="organization" {...register('company')} />
            </label>
          </div>
        </section>
        {error && <p role="alert">{error}</p>}
        {pilot && <p className="muted">The shop uses your contact details and files to process this order. Read our <Link href="/privacy" className="link" target="_blank" rel="noreferrer">privacy policy</Link>.</p>}
        <div className={styles.end}>
          <Link className="btn" href={back}>Cancel</Link>
          <button className={'btn primary ' + (session ? '' : portal.brandButton)} type="submit">
            {isSubmitting ? (progress < 100 ? 'Uploading ' + progress + '%' : 'Submitting…') : preview ? 'Preview only' : 'Submit request'}
            <ArrowRight size={17} />
          </button>
        </div>
      </fieldset>
    </form>
  </div>
}

export function NewRequest({ slug, session, preview }: { slug: string; session?: Session; preview?: boolean }) {
  const { business, error } = useBrand(slug, session?.business ?? undefined)
  if (error) return <Problem message={error} />
  if (!business) return <Loading />
  const form = <Suspense fallback={<Loading />}><SubmissionForm business={business} session={session} preview={preview} /></Suspense>
  return session ? form : <Frame brand={business}><main>{form}</main></Frame>
}
