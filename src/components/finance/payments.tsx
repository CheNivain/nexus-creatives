"use client";

import { useState, type FormEvent } from "react";
import { Check, ExternalLink, Paperclip } from "lucide-react";
import { api } from "@/lib/api";
import type { FileInfo } from "@/lib/types";
import {
  colomboDay,
  currency,
  localDate,
  methods,
  recordPayment,
  type AccountRow,
  type Option,
} from "@/lib/finance";
import { Upload } from "@/components/ui/upload";
import { Loading, Modal, useFinance } from "./common";
import styles from "./finance.module.css";

type Actions = { close: () => void; saved: (message: string) => void };

export function PaymentEditor({
  selected,
  close,
  saved,
}: Actions & { selected?: string }) {
  const { data: options, error } = useFinance<Option[]>("options", {
    section: "payments",
  });
  const [invoice, setInvoice] = useState(selected ?? "");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<number>();
  const [problem, setProblem] = useState("");
  const [operation] = useState(() => crypto.randomUUID());
  const busy = progress !== undefined;
  const max = options?.find((item) => item.id === invoice)?.available;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const parsed = recordPayment.safeParse({
      invoice_id: invoice,
      amount: Number(form.get("amount")),
      method: form.get("method"),
      reference: form.get("reference"),
      paid_at: form.get("paid_at"),
    });
    if (!parsed.success) return setProblem(parsed.error.issues[0].message);
    setProgress(0);
    setProblem("");
    try {
      await api(
        "finance/record",
        { data: parsed.data, receipt: files[0], operation },
        setProgress,
      );
      saved("Payment recorded. Verify it to update the invoice balance.");
    } catch (e) {
      setProblem((e as Error).message);
      setProgress(undefined);
    }
  }
  return (
    <Modal
      title="Record payment"
      close={() => !busy && close()}
      description="Record an advance, partial payment or full settlement. Pending entries reserve the invoice balance."
    >
      {!options ? (
        <Loading error={error} />
      ) : !options.length ? (
        <p className="muted">
          No invoices with unallocated balances. Check pending payments or issue
          a new invoice.
        </p>
      ) : (
        <form onSubmit={submit} className={styles.form}>
          <label className="field">
            Invoice
            <select
              value={invoice}
              required
              onChange={(e) => setInvoice(e.target.value)}
            >
              <option value="">Select outstanding invoice…</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          {max != null && (
            <div className={styles.summary}>
              Available to record <strong>{currency(max)}</strong>
            </div>
          )}
          <div className={styles.two}>
            <label className="field">
              Amount (LKR)
              <input
                type="number"
                name="amount"
                required
                min=".01"
                max={max}
                step=".01"
                placeholder="0.00"
              />
            </label>
            <label className="field">
              Payment date
              <input
                type="date"
                name="paid_at"
                required
                max={colomboDay()}
                defaultValue={colomboDay()}
              />
            </label>
            <label className="field">
              Method
              <select name="method">
                {Object.entries(methods).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Reference
              <input
                name="reference"
                maxLength={160}
                placeholder="Optional reference"
              />
            </label>
          </div>
          <div className="field">
            Receipt (optional)
            <Upload files={files} onChange={setFiles} multiple={false} />
          </div>
          {busy && !!files.length && (
            <progress aria-label="Upload progress" value={progress} max={100} />
          )}
          {problem && <Loading error={problem} />}
          <div className={styles.footer}>
            <button
              className="btn"
              type="button"
              onClick={close}
              disabled={busy}
            >
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              {busy ? "Saving…" : "Record payment"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

function Receipt({ id }: { id: string }) {
  const { data, error } = useFinance<FileInfo>("receipt", { id });
  return data ? (
    <a className="btn" href={data.url} target="_blank" rel="noreferrer">
      <Paperclip size={15} /> View receipt <ExternalLink size={14} />
    </a>
  ) : (
    <Loading error={error} />
  );
}

export function ReviewPayment({
  row,
  close,
  saved,
}: Actions & { row: AccountRow }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const pending = row.status === "Pending";
  async function decide(decision: "verify" | "reject") {
    if (busy) return;
    setBusy(true);
    try {
      await api("finance/review", { id: row.id, decision });
      saved(
        decision === "verify"
          ? "Payment verified. Balance updated."
          : "Payment rejected. Reserved amount released.",
      );
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={pending ? "Review payment" : "Payment details"}
      close={() => !busy && close()}
      description={
        pending
          ? "Check your records before verifying. Verification and rejection are final."
          : row.status
      }
    >
      <div className={styles.summary}>
        <div className={styles.split}>
          Invoice<strong>{row.number}</strong>
        </div>
        <div className={styles.split}>
          Customer<strong>{row.name}</strong>
        </div>
        <div className={styles.split}>
          Date<strong>{localDate(row.date)}</strong>
        </div>
        <div className={styles.split}>
          Method<strong>{row.method && methods[row.method]}</strong>
        </div>
        <div className={styles.split}>
          Reference<strong>{row.reference || "—"}</strong>
        </div>
        <strong className={styles.split}>
          Payment<span>{currency(row.total)}</span>
        </strong>
      </div>
      {row.receipt_id && <Receipt id={row.id} />}
      {problem && <Loading error={problem} />}
      {pending && (
        <div className={styles.footer}>
          <button
            className="btn danger"
            onClick={() => decide("reject")}
            disabled={busy}
          >
            Reject
          </button>
          <button
            className="btn primary"
            onClick={() => decide("verify")}
            disabled={busy}
          >
            <Check size={15} />
            Verify payment
          </button>
        </div>
      )}
    </Modal>
  );
}
