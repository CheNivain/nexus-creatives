"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  ArrowRight,
  Check,
  CheckCheck,
  ShieldCheck,
  Scan,
  Maximize2,
  Minus,
  Plus,
  Layers3,
  MessageSquareText,
  MousePointer2,
  FileImage,
  Menu,
  X,
  CirclePlay,
  Inbox,
  Printer,
  ChevronDown,
  FileCheck2,
  UsersRound,
  ClipboardList,
} from "lucide-react";
import type { Plan } from "@/lib/types";
import { Brand } from "./ui/brand";
import { Button } from "./ui/button";
import { api, toast } from "@/lib/api";
import styles from "./landing.module.css";
const pilot = process.env.NEXT_PUBLIC_PILOT === "1";
const nav = [
  ["Features", "features"],
  ["How it works", "how-it-works"],
  ["Pricing", "pricing"],
  ["FAQ", "faq"],
];
const features = [
  [
    Inbox,
    "Request management",
    "Collect briefs, specifications and files through a branded customer portal.",
  ],
  [
    Layers3,
    "Artwork versioning",
    "Keep every draft on file and compare revisions side by side.",
  ],
  [
    MessageSquareText,
    "Client feedback",
    "Keep conversations with the right job, from the first question to final sign-off.",
  ],
  [
    ShieldCheck,
    "Production approval",
    "Give your print team the exact file your customer approved.",
  ],
] as const;
const steps = [
  [
    ClipboardList,
    "Collect the brief",
    "Share your studio link or QR code. Customers can upload print-ready work or request a design from scratch.",
  ],
  [
    UsersRound,
    "Review together",
    "Assign a designer and send a proof. Your customer can zoom in, compare versions and ask for changes.",
  ],
  [
    Printer,
    "Send to print",
    "Capture the customer’s approval of the artwork and specifications. Track production through collection or delivery.",
  ],
] as const;
const faqs = [
  [
    "Do customers need an account?",
    pilot
      ? "No. Anyone with the unused link can claim the order and approve printing. Customers should keep the link private, open it on a trusted device and bookmark the order page. They can return in the same browser for up to seven days from submission."
      : "No. Customers can submit requests from a browser and review proofs through a private tracking link.",
  ],
  [
    "Can we keep using WhatsApp?",
    "Yes. Share your studio portal through WhatsApp and start a conversation from a job. Customers approve the exact version inside Nexus Creatives.",
  ],
  [
    "What happens if a design changes after approval?",
    "A change to the print specifications before production requires a new proof and a new approval. The original file and its approval record stay on file.",
  ],
  [
    "What artwork formats can I review?",
    "The proof viewer supports JPEG, PNG, WebP and multi-page PDFs. Customers can view their proof fullscreen and download the approval record as a PDF.",
  ],
];
function Proof() {
  const [zoom, setZoom] = useState(100),
    [comments, setComments] = useState(true);
  const modal = useRef<HTMLDialogElement>(null);
  return (
    <div className={styles.stage}>
      <div className={styles.frame}>
        <div className={styles.toolbar}>
          <FileImage size={18} />
          <b>Sola — Packaging Design</b>
          <span>v3</span>
          <button
            aria-label="View fullscreen"
            onClick={() => modal.current?.showModal()}
          >
            <Maximize2 size={16} />
          </button>
        </div>
        <div className={styles.art}>
          <img
            style={{ transform: "scale(" + zoom / 100 + ")" }}
            src="/sola.webp"
            alt="Sola blood orange soda can surrounded by fresh citrus slices"
          />
        </div>
        <div className={styles.controls}>
          <button
            aria-label="Zoom out"
            disabled={zoom <= 100}
            onClick={() => setZoom(zoom - 25)}
          >
            <Minus size={16} />
          </button>
          {zoom}%
          <button
            aria-label="Zoom in"
            disabled={zoom >= 200}
            onClick={() => setZoom(zoom + 25)}
          >
            <Plus size={16} />
          </button>
          <i />
          <button aria-label="Fit proof to view" onClick={() => setZoom(100)}>
            <Scan size={16} />
          </button>
          <button
            aria-pressed={comments}
            aria-label="Show review comments"
            onClick={() => setComments(!comments)}
          >
            <MessageSquareText size={16} />1
          </button>
        </div>
        {comments && (
          <>
            <div className={styles.cursor}>
              <MousePointer2
                size={27}
                fill="#6549ef"
                color="white"
                strokeWidth={1.25}
              />
              <span>Amaya</span>
            </div>
            <div className={styles.comment}>
              <img src="/amaya.webp" alt="" />
              <div>
                <strong>Amaya Silva</strong>
                <small>Just now</small>
                <p>Love the new colours! Ready to print.</p>
              </div>
            </div>
          </>
        )}
        <div className={styles.approved}>
          <span>
            <Check size={15} strokeWidth={3} />
          </span>
          Approved for production
        </div>
      </div>
      <dialog
        className={styles.preview}
        ref={modal}
        aria-label="Packaging proof"
      >
        <button
          className="btn"
          onClick={() => modal.current?.close()}
          aria-label="Close proof"
        >
          <X size={19} />
        </button>
        <img src="/sola.webp" alt="Sola packaging design" />
      </dialog>
    </div>
  );
}
export function Landing({
  plans,
  trial,
  local,
  signedIn,
}: {
  plans: Plan[];
  trial: number;
  local: boolean;
  signedIn: boolean;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  async function demo() {
    if (signedIn) return location.assign("/app");
    setBusy(true);
    try {
      await api("auth/demo", { email: "owner@colombo.test" });
      location.assign("/app");
    } catch (e) {
      toast((e as Error).message, "error");
      setBusy(false);
    }
  }
  return (
    <div className={styles.home}>
      <header className={styles.header}>
        <div className={styles.wrap}>
          <Brand />
          <nav data-open={open}>
            {nav.map(([label, id]) => (
              <a key={id} href={"#" + id} onClick={() => setOpen(false)}>
                {label}
              </a>
            ))}
          </nav>
          <div className={styles.actions}>
            {!signedIn && <Link href="/login">Sign in</Link>}
            <Button asChild>
              <Link href={signedIn ? "/app" : "/register"}>
                {signedIn ? "Workspace" : "Get started"}
                <ArrowRight size={16} />
              </Link>
            </Button>
            <button
              className={styles.menu}
              aria-label="Navigation"
              onClick={() => setOpen(!open)}
            >
              {open ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <section className={styles.hero}>
          <div className={styles.wrap}>
            <div className={styles.copy}>
              <div className={styles.kicker}>
                <span />
                Built for print studios
              </div>
              <h1>
                Creative work.
                <br />
                <em>Clear approvals.</em>
              </h1>
              <p>
                Manage design requests, collect feedback, and get artwork
                approved for print. All in one workspace.
              </p>
              <div className={styles.ctas}>
                <Button asChild size="lg">
                  <Link href={signedIn ? "/app" : "/register"}>
                    {signedIn
                      ? "Open workspace"
                      : trial
                        ? "Start free trial"
                        : "Get started"}
                    <ArrowRight size={18} />
                  </Link>
                </Button>
                {local && !signedIn ? (
                  <Button
                    variant="outline"
                    size="lg"
                    onClick={demo}
                    disabled={busy}
                  >
                    <CirclePlay size={19} />
                    {busy ? "Opening…" : "Explore demo"}
                  </Button>
                ) : (
                  <Button size="lg" variant="outline" asChild>
                    <a href="#how-it-works">How it works</a>
                  </Button>
                )}
              </div>
              <div className={styles.note}>
                <CheckCheck size={16} />
                {!!trial && trial + "-day free trial · "}No credit card required
              </div>
            </div>
            <Proof />
          </div>
        </section>
        <section className={styles.features} id="features">
          <div className={styles.wrap}>
            {features.map(([Icon, title, body]) => (
              <article key={title}>
                <div>
                  <Icon size={21} strokeWidth={1.9} />
                </div>
                <h3>{title}</h3>
                <p>{body}</p>
              </article>
            ))}
          </div>
        </section>
        <section className={styles.block} id="how-it-works">
          <div className={styles.wrap}>
            <span className="eyebrow">How it works</span>
            <h2>From brief to print.</h2>
            <div className={styles.thirds}>
              {steps.map(([Icon, title, body], i) => (
                <article key={title}>
                  <div className="row justify-between">
                    <Icon size={25} />
                    <span className="eyebrow">0{i + 1}</span>
                  </div>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className={styles.block} id="pricing">
          <div className={styles.wrap}>
            <span className="eyebrow">Pricing</span>
            <h2>Choose your studio plan.</h2>
            {pilot && <p>Pilot prices are indicative. Your trial has no automatic billing.</p>}
            <div className={styles.thirds}>
              {plans.map((p) => (
                <article className="panel" key={p.id}>
                  <h3>{p.name}</h3>
                  <strong>
                    LKR {Number(p.price).toLocaleString("en-US")}
                  </strong>{" "}
                  / month
                  <p>
                    {p.staff_limit} staff accounts
                    <br />
                    {p.request_limit.toLocaleString("en-US")} requests per month
                    <br />
                    {pilot
                      ? "Pilot uploads up to 3 MiB"
                      : Math.round(p.storage_limit / 1073741824) + " GB private storage"}
                  </p>
                  <Button asChild variant="outline">
                    <Link href="/register">
                      Get started <ArrowRight size={15} />
                    </Link>
                  </Button>
                </article>
              ))}
            </div>
          </div>
        </section>
        <section className={styles.block} id="faq">
          <div className={styles.wrap}>
            <span className="eyebrow">FAQ</span>
            <h2>Common questions.</h2>
            {faqs.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <ChevronDown size={18} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className={styles.wrap}>
        <Brand />
        {pilot ? (
          <nav className="row gap-5" aria-label="Site policies">
            <Link href="/privacy">Privacy policy</Link>
            <Link href="/terms">Terms of use</Link>
          </nav>
        ) : (
          <span>Create. Collaborate. Approve.</span>
        )}
        <Link href="/login" className="row">
          <FileCheck2 size={16} />
          Sign in
        </Link>
      </footer>
    </div>
  );
}
