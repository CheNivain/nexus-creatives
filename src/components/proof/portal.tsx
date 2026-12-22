'use client'

import Link from 'next/link'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowRight, Clock3, Globe, LogIn, Mail, MapPin, MessageCircle, Phone } from 'lucide-react'
import { api } from '@/lib/api'
import type { Business } from '@/lib/types'
import { pilot } from './pilot'
import styles from './portal.module.css'

type Brand = Pick<Business, 'name' | 'slug' | 'color' | 'whatsapp' | 'email' | 'phone'> & { logo_url?: string | null }

export function whatsapp(number: string, message: string) {
  const digits = number.replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '94')
  return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message)
}

export function Loading() {
  return <div className={styles.center} role="status"><span className="spinner" /> Loading…</div>
}

export function Problem({ message }: { message: string }) {
  return <div className={styles.center} role="alert">
    <h2>Unable to open this page</h2>
    <p>{message}</p>
    <button className="btn" onClick={() => window.location.reload()}>Try again</button>
    <Link href="/">Back to Nexus Creatives</Link>
  </div>
}

export function useBrand(slug: string, known?: Business) {
  const [business, setBusiness] = useState<Business | undefined>(known)
  const [error, setError] = useState('')
  useEffect(() => {
    if (known) return
    let active = true
    api<Business>('public/business', {slug}).then(value => {
      if (active) setBusiness(value)
    }).catch(reason => { if (active) setError(reason.message) })
    return () => { active = false }
  }, [slug, known])
  return { business, error }
}

// Give bright business colours a legible text and button treatment.
function brandStyles(hex: string) {
  const [r, g, b] = [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16) / 255)
  const linear = (v: number) => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
  return { '--brand': hex, '--ink': luminance > 0.18 ? '#101524' : '#fff' } as CSSProperties
}

export function Frame({ brand, children }: { brand: Brand; children: ReactNode }) {
  return <div className={styles.frame} style={brandStyles(brand.color)}>
    <header>
      <div className={styles.bar}>
        <Link href={'/p/' + brand.slug} className={styles.brand}>
          {brand.logo_url ? <img src={brand.logo_url} alt="" /> :
            <span>{brand.name.split(/\s+/).slice(0, 2).map(n => n.charAt(0)).join('').toUpperCase()}</span>}
          <strong>{brand.name}</strong>
        </Link>
        <nav>
          {brand.whatsapp && <a href={whatsapp(brand.whatsapp, 'Hello ' + brand.name + ', I have a question about printing.')}
            target="_blank" rel="noreferrer" aria-label="Chat on WhatsApp" className="btn ghost">
            <MessageCircle size={17} /><span>WhatsApp</span>
          </a>}
          {pilot
            ? <a href={'mailto:' + brand.email} className="btn" aria-label="Email the shop">Email shop</a>
            : <Link href="/app" className="btn"><LogIn size={16} />My orders</Link>}
        </nav>
      </div>
    </header>
    {children}
    <footer className={styles.footer}>
      <span>Powered by <Link href="/">Nexus Creatives</Link></span>
      {pilot && <nav className="row" aria-label="Site policies">
        <Link href="/privacy" target="_blank" rel="noreferrer">Privacy policy</Link>
        <Link href="/terms" target="_blank" rel="noreferrer">Terms of use</Link>
      </nav>}
      <a href={'mailto:' + brand.email}>{brand.email}</a>
    </footer>
  </div>
}

function Illustration({ artwork }: { artwork: boolean }) {
  return <svg className={styles.art} width="176" height="108" viewBox="0 0 176 108" aria-hidden="true" fill="none">
    {artwork ? <>
      <g transform="rotate(10 92 56)">
        <rect x="61" y="11" width="72" height="89" rx="6" fill="currentColor" />
        <rect x="61" y="11" width="72" height="89" rx="6" fill="white" opacity=".48" />
      </g>
      <g transform="rotate(-8 83 60)">
        <rect x="44" y="9" width="73" height="88" rx="6" fill="white" stroke="#202338" strokeWidth="1.5" />
        <rect x="52" y="18" width="57" height="53" rx="3" fill="currentColor" />
        <path d="M52 68V53L68 39L84 55L98 43L109 52V68Z" fill="white" opacity=".9" />
        <circle cx="90" cy="32" r="7" fill="#ffd06b" />
        <path d="M54 80H98M54 86H82" stroke="#202338" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <circle cx="125" cy="76" r="17" fill="#202338" />
      <path d="M125 84V68M118 75L125 68L132 75" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </> : <>
      <g transform="rotate(-8 86 54)">
        <rect x="43" y="16" width="87" height="76" rx="4" fill="white" stroke="#202338" strokeDasharray="4 3" />
        {[39, 126].map(x => [12, 88].map(y => <rect key={x + '-' + y} x={x} y={y} width="8" height="8" rx="2" fill="#202338" />))}
        <circle cx="76" cy="44" r="23" fill="#ffd06b" />
        <path d="M57 80L90 26L121 80Z" fill="currentColor" />
      </g>
      <g transform="rotate(39 116 57)" stroke="#202338" strokeWidth="1.75">
        <rect x="108" y="11" width="17" height="70" rx="4" fill="white" />
        <rect x="108" y="21" width="17" height="60" fill="#ffd06b" />
        <path d="M108 81L116.5 97L125 81Z" fill="white" />
        <path d="M113 91L116.5 97L120 91Z" fill="#202338" />
        <path d="M116.5 22V80" />
      </g>
    </>}
  </svg>
}

export function Portal({ slug }: { slug: string }) {
  const { business, error } = useBrand(slug)
  if (error) return <Problem message={error} />
  if (!business) return <Loading />

  return <Frame brand={business}>
    <main className={styles.home}>
      <div className={styles.lead}>
        <h1>Start a print request</h1>
        <p>{business.description || 'Choose how you’d like to get started with ' + business.name + '.'}</p>
      </div>
      <div className={styles.choices}>
        {(['artwork', 'design'] as const).map(kind => {
          const hasArtwork = kind === 'artwork'
          const title = hasArtwork ? 'I already have artwork' : 'I need a design created'
          return <Link key={kind} className={styles.choice} aria-label={title} href={'/p/' + slug + '/new?kind=' + kind}>
            <div className={styles.graphic}><Illustration artwork={hasArtwork} /></div>
            <h2>{title}</h2>
            <p>{hasArtwork ? 'Upload your files and tell us how you’d like them printed.' :
              'Share your ideas, references and requirements with our design team.'}</p>
            <span>{hasArtwork ? 'Upload artwork' : 'Start design brief'}<ArrowRight size={17} /></span>
          </Link>
        })}
      </div>
      {pilot && <p className="muted mt-6 text-center">No account needed. Keep your one-time link private. Anyone with the unused link can open the order and approve printing.</p>}
      <section className={styles.info}>
        <h2>{business.name}</h2>
        <ul>{business.services.map(item => <li key={item}>{item}</li>)}</ul>
        <div className={styles.contact}>
          {business.address && <span><MapPin />{business.address}</span>}
          {business.hours && <span><Clock3 />{business.hours}</span>}
          {business.phone && <a href={'tel:' + business.phone}><Phone />{business.phone}</a>}
          <a href={'mailto:' + business.email}><Mail />{business.email}</a>
          {business.website && <a target="_blank" rel="noreferrer" href={business.website}><Globe />Website</a>}
        </div>
      </section>
    </main>
  </Frame>
}
