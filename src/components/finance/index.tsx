"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Paperclip,
  Plus,
  Search,
} from "lucide-react";
import { api, toast } from "@/lib/api";
import type { Session } from "@/lib/types";
import {
  currency,
  localDate,
  methods,
  pageSize,
  type AccountRow,
  type FinancialDocument,
  type ListInput,
  type Section,
} from "@/lib/finance";
import { Loading, useFinance } from "./common";
import { DownloadDocument } from "./documents";
import { Editor } from "./editor";
import { PaymentEditor, ReviewPayment } from "./payments";
import styles from "./finance.module.css";

export { Analytics } from "./analytics";

const ledgers = {
  quotations: {
    label: "Quotations",
    action: "New quotation",
    statuses: ["Sent", "Invoiced", "Expired"],
  },
  invoices: {
    label: "Invoices",
    action: "New invoice",
    statuses: ["Open", "Part paid", "Paid", "Overdue"],
  },
  payments: {
    label: "Payments",
    action: "Record payment",
    statuses: ["Pending", "Verified", "Rejected"],
  },
};
type OpenPanel =
  | {
      kind: "quotations" | "invoices" | "payments";
      selected?: string;
      source?: FinancialDocument;
    }
  | { kind: "review"; row: AccountRow };

export function Finance({
  section,
  session,
}: {
  section: Section;
  session: Session;
}) {
  return <Ledger key={session.business?.id + section} section={section} />;
}

function Ledger({ section }: { section: Section }) {
  const settings = ledgers[section];
  const [panel, setPanel] = useState<OpenPanel>();
  const [filter, setFilter] = useState<ListInput>({
    section,
    q: "",
    status: "",
    sort: "newest",
    page: 1,
  });
  const [revision, refresh] = useState(0);
  const { data, error } = useFinance<AccountRow[]>("list", filter, revision);
  const total = data?.[0]?.row_count ?? 0;
  const first = (filter.page - 1) * pageSize;
  const filtered = filter.status || filter.q;
  const update = (next: Partial<ListInput>) =>
    setFilter((current) => ({ ...current, page: 1, ...next }));
  const close = () => setPanel(undefined);

  useEffect(() => {
    const target = new URLSearchParams(location.search).get("request");
    if (target && section !== "payments") {
      setPanel({ kind: section, selected: target });
      window.history.replaceState(null, "", location.pathname);
    }
  }, [section]);

  async function convert(row: AccountRow) {
    try {
      const source = await api<FinancialDocument>("finance/source", {
        ledger: "quotations",
        id: row.id,
        request_id: row.request_id,
      });
      setPanel({ kind: "invoices", source });
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }
  function saved(message: string) {
    close();
    refresh((v) => v + 1);
    update({ status: "", q: "", sort: "newest" });
    toast(message);
  }

  return (
    <section className={styles.page}>
      <div className={styles.split}>
        <h1 className="page-title">{settings.label}</h1>
        <button
          className="btn primary"
          onClick={() => setPanel({ kind: section })}
        >
          <Plus size={16} />
          {settings.action}
        </button>
      </div>
      <div className={"panel " + styles.ledger}>
        <div className={styles.toolbar}>
          <label className={styles.search}>
            <Search size={16} />
            <input
              type="search"
              aria-label="Search records"
              placeholder="Search by number, customer or request"
              maxLength={150}
              value={filter.q}
              onChange={(e) => update({ q: e.target.value })}
            />
          </label>
          <select
            value={filter.status}
            onChange={(e) => update({ status: e.target.value })}
            aria-label="Filter by status"
          >
            <option value="">All statuses</option>
            {settings.statuses.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            value={filter.sort}
            onChange={(e) =>
              update({ sort: e.target.value as ListInput["sort"] })
            }
            aria-label="Sort records"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="highest">Highest amount</option>
            <option value="lowest">Lowest amount</option>
          </select>
        </div>
        {!data ? (
          <Loading error={error} />
        ) : !data.length ? (
          <div className={styles.empty}>
            <FileText size={28} />
            <strong>
              {filtered ? "No matching records" : "No " + section + " yet"}
            </strong>
            {filtered ? (
              <button
                className="btn sm"
                onClick={() => update({ q: "", status: "" })}
              >
                Clear filters
              </button>
            ) : (
              <p>
                {section === "payments"
                  ? "Record payments against an issued invoice."
                  : "Select a request to create your first document."}
              </p>
            )}
          </div>
        ) : (
          <>
            <table className={"data-table " + styles.table}>
              <thead>
                <tr>
                  <th>{section === "quotations" ? "Quotation" : "Invoice"}</th>
                  <th>Request</th>
                  <th>
                    {section === "quotations"
                      ? "Valid until"
                      : section === "invoices"
                        ? "Due date"
                        : "Paid on"}
                  </th>
                  <th>Status</th>
                  <th>Amount</th>
                  <th aria-label="Actions"></th>
                </tr>
              </thead>
              <tbody>
                {data.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <strong>{row.number}</strong>
                      <small title={row.name}>{row.name}</small>
                    </td>
                    <td>
                      <Link href={"/app/requests/" + row.request_id}>
                        {row.request_reference}
                      </Link>
                      <small title={row.title}>{row.title}</small>
                    </td>
                    <td>
                      {localDate(row.due_date || row.date)}
                      {row.method && (
                        <small>
                          {methods[row.method]}{" "}
                          {row.receipt_id && <Paperclip size={13} />}
                        </small>
                      )}
                    </td>
                    <td>
                      <span className={styles.pill} data-state={row.status}>
                        {row.status}
                      </span>
                    </td>
                    <td>
                      <strong>{currency(row.total)}</strong>
                      {section === "invoices" && (
                        <small>
                          {currency(
                            Math.round((row.total - row.paid) * 100) / 100,
                          )}{" "}
                          due
                        </small>
                      )}
                    </td>
                    <td>
                      <div className={styles.actions}>
                        {section !== "payments" && (
                          <DownloadDocument
                            document={{
                              ledger: section,
                              request_id: row.request_id,
                              id: row.id,
                              number: row.number,
                            }}
                          />
                        )}
                        {section === "quotations" &&
                          row.status !== "Invoiced" && (
                            <button
                              className="btn sm"
                              onClick={() => convert(row)}
                            >
                              Convert
                            </button>
                          )}
                        {section === "invoices" && row.available > 0 && (
                          <button
                            className="btn sm"
                            onClick={() =>
                              setPanel({ kind: "payments", selected: row.id })
                            }
                          >
                            Record payment
                          </button>
                        )}
                        {section === "payments" && (
                          <button
                            className="btn sm"
                            onClick={() => setPanel({ kind: "review", row })}
                          >
                            {row.status === "Pending" ? "Review" : "Details"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className={styles.pagination}>
              <span>
                {first + 1}–{first + data.length} of {total}
              </span>
              <button
                className="btn sm"
                aria-label="Previous page"
                onClick={() => update({ page: filter.page - 1 })}
                disabled={first === 0}
              >
                <ChevronLeft size={16} />
              </button>
              <button
                className="btn sm"
                aria-label="Next page"
                onClick={() => update({ page: filter.page + 1 })}
                disabled={first + pageSize >= total}
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </>
        )}
      </div>
      {panel &&
        (panel.kind === "review" ? (
          <ReviewPayment close={close} saved={saved} row={panel.row} />
        ) : panel.kind === "payments" ? (
          <PaymentEditor
            close={close}
            saved={saved}
            selected={panel.selected}
          />
        ) : (
          <Editor
            close={close}
            saved={saved}
            ledger={panel.kind}
            selected={panel.selected}
            source={panel.source}
          />
        ))}
    </section>
  );
}
