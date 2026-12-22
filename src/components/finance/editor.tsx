"use client";

import { useState, type FormEvent } from "react";
import { Plus, Send, X } from "lucide-react";
import { api } from "@/lib/api";
import {
  colomboDay,
  createDocument,
  currency,
  totals,
  type FinancialDocument,
  type Ledger,
  type Line,
  type Option,
} from "@/lib/finance";
import { Loading, Modal, useFinance } from "./common";
import styles from "./finance.module.css";

type Props = {
  ledger: Ledger;
  selected?: string;
  source?: FinancialDocument;
  close: () => void;
  saved: (message: string) => void;
};
const pilot = process.env.NEXT_PUBLIC_PILOT === "1";
const blank = { description: "", quantity: 1, unit_price: 0 };

export function Editor({ ledger, selected, source, close, saved }: Props) {
  const quote = ledger === "quotations";
  const title = quote ? "quotation" : "invoice";
  const { data: options, error } = useFinance<Option[]>("options", {
    section: ledger,
  });
  const [items, setItems] = useState<Line[]>(source?.items ?? [blank]);
  const [discount, setDiscount] = useState(source?.discount ?? 0);
  const [tax, setTax] = useState(source?.tax ?? 0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [operation] = useState(() => crypto.randomUUID());
  const computed = totals(items, discount, tax);

  function change(index: number, patch: Partial<Line>) {
    setItems((current) =>
      current.map((line, i) => (index === i ? { ...line, ...patch } : line)),
    );
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const parsed = createDocument.safeParse({
      ledger,
      request_id: source?.request_id ?? form.get("request"),
      items,
      discount,
      tax,
      notes: form.get("notes"),
      due_date: form.get("due"),
      quotation_id: source?.id,
    });
    if (!parsed.success) return setProblem(parsed.error.issues[0].message);
    setBusy(true);
    setProblem("");
    try {
      const result = await api<{ number: string }>("finance/issue", {
        data: parsed.data,
        operation,
      });
      saved(
        result.number +
          (pilot
            ? " issued. Share the PDF with the customer."
            : " sent to the customer."),
      );
    } catch (e) {
      setProblem((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal
      close={() => !busy && close()}
      title={source ? "Convert to invoice" : "New " + title}
      description={
        source
          ? "Review the amounts from " +
            source.number +
            " before issuing the invoice."
          : pilot
            ? "The PDF appears on the order page. Share it directly if guest access has expired. No email is sent."
            : "The customer will receive a link to the PDF in their request."
      }
    >
      {!options ? (
        <Loading error={error} />
      ) : !options.length ? (
        <p className="muted">
          {pilot
            ? "Share your portal so a customer can submit a request."
            : "Create a request first."}{" "}
          Cancelled jobs cannot be billed.
        </p>
      ) : (
        <form className={styles.form} onSubmit={submit}>
          <div className={styles.pair}>
            <label className="field">
              Request
              <select
                required
                name="request"
                disabled={!!source}
                defaultValue={source?.request_id ?? selected ?? ""}
              >
                <option value="">Select request…</option>
                {options.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {quote ? "Valid until" : "Due date"}
              <input
                type="date"
                min={colomboDay()}
                defaultValue={colomboDay(14)}
                required
                name="due"
              />
            </label>
          </div>
          <div className={styles.lines}>
            {items.map((item, index) => (
              <div className={styles.item} key={index}>
                <label className="field">
                  Description
                  <input
                    required
                    maxLength={180}
                    value={item.description}
                    placeholder="e.g. A5 flyers"
                    onChange={(e) =>
                      change(index, { description: e.target.value })
                    }
                  />
                </label>
                <label className="field">
                  Qty
                  <input
                    required
                    min={1}
                    max={10000000}
                    type="number"
                    value={item.quantity || ""}
                    onChange={(e) =>
                      change(index, { quantity: Number(e.target.value) })
                    }
                  />
                </label>
                <label className="field">
                  Unit price (LKR)
                  <input
                    required
                    min={0}
                    step=".01"
                    type="number"
                    value={item.unit_price || ""}
                    placeholder="0.00"
                    onChange={(e) =>
                      change(index, { unit_price: Number(e.target.value) })
                    }
                  />
                </label>
                <button
                  type="button"
                  className="btn sm ghost"
                  disabled={items.length === 1}
                  aria-label={`Remove item ${index + 1}`}
                  onClick={() => setItems(items.filter((_, i) => i !== index))}
                >
                  <X size={16} />
                </button>
              </div>
            ))}
            {items.length < 50 && (
              <button
                type="button"
                className="btn sm"
                onClick={() => setItems([...items, blank])}
              >
                <Plus size={14} />
                Add item
              </button>
            )}
          </div>
          <div className={styles.two}>
            <label className="field">
              Discount (LKR)
              <input
                type="number"
                min={0}
                step=".01"
                placeholder="0"
                value={discount || ""}
                onChange={(e) => setDiscount(Number(e.target.value))}
              />
            </label>
            <label className="field">
              Tax (%)
              <input
                type="number"
                min={0}
                max={100}
                step=".01"
                placeholder="0"
                value={tax || ""}
                onChange={(e) => setTax(Number(e.target.value))}
              />
            </label>
          </div>
          <label className="field">
            Notes
            <textarea
              name="notes"
              rows={2}
              defaultValue={source?.notes}
              maxLength={1000}
              placeholder="Optional terms or payment details"
            />
          </label>
          <div className={styles.summary} aria-live="polite">
            <div className={styles.split}>
              Subtotal<span>{currency(computed.subtotal)}</span>
            </div>
            <div className={styles.split}>
              Tax after discount<span>{currency(computed.taxAmount)}</span>
            </div>
            <strong className={styles.split}>
              Total<span>{currency(computed.total)}</span>
            </strong>
          </div>
          {problem && <Loading error={problem} />}
          <div className={styles.footer}>
            <button
              type="button"
              className="btn"
              onClick={close}
              disabled={busy}
            >
              Cancel
            </button>
            <button className="btn primary" disabled={busy}>
              <Send size={15} />
              {pilot
                ? busy
                  ? "Issuing…"
                  : "Issue " + title
                : busy
                  ? "Sending…"
                  : "Send " + title}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
