"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import type { DocumentLink } from "@/lib/finance";
import { download, toast } from "@/lib/api";
import { Loading, useFinance } from "./common";
import styles from "./finance.module.css";

export function DownloadDocument({
  document,
  token,
  showNumber = false,
}: {
  document: DocumentLink;
  token?: string | null;
  showNumber?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    try {
      await download(
        "finance/pdf",
        { ...document, token },
        document.number + ".pdf",
      );
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      type="button"
      className="btn sm"
      disabled={busy}
      onClick={save}
      aria-label={"Download " + document.number + " PDF"}
    >
      <Download size={14} />
      {showNumber ? document.number : "PDF"}
    </button>
  );
}

export function FinancialDocuments({
  requestId,
  token,
}: {
  requestId: string;
  token?: string | null;
}) {
  const { data, error } = useFinance<DocumentLink[]>("documents", {
    request_id: requestId,
    token,
  });
  if (error) return <Loading error={error} />;
  if (!data?.length) return null;
  return (
    <div className={styles.documents}>
      <h3>Quotations &amp; invoices</h3>
      <div className={styles.actions}>
        {data.map((item) => (
          <DownloadDocument
            key={item.id}
            document={item}
            token={token}
            showNumber
          />
        ))}
      </div>
    </div>
  );
}
