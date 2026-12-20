"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, X } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { api } from "@/lib/api";
import styles from "./finance.module.css";

export function useFinance<T>(
  endpoint: string,
  params: Record<string, unknown>,
  revision = 0,
): { data?: T; error?: string; previous?: T } {
  const json = JSON.stringify(params);
  const key = endpoint + "/" + revision + "/" + json;
  const [result, setResult] = useState<{
    key: string;
    data?: T;
    error?: string;
  }>();
  useEffect(() => {
    let ignore = false;
    const timer = setTimeout(
      () => {
        api<T>("finance/" + endpoint, JSON.parse(json))
          .then((data) => {
            if (!ignore) setResult({ key, data });
          })
          .catch((error) => {
            if (!ignore) setResult({ key, error: error.message });
          });
      },
      endpoint === "list" ? 170 : 0,
    );
    return () => {
      ignore = true;
      clearTimeout(timer);
    };
  }, [key, json, endpoint]);
  return result?.key === key ? result : { previous: result?.data };
}

export function Loading({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className={styles.error}>
      <AlertCircle size={16} />
      {error}
    </p>
  ) : (
    <div className={styles.loading} role="status">
      <span className="spinner" /> Loading…
    </div>
  );
}

export function Modal({
  title,
  description,
  close,
  children,
}: {
  title: string;
  description: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className={styles.overlay} />
        <Dialog.Content
          className={styles.modal}
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <div className={styles.split}>
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="btn sm ghost" aria-label="Close">
              <X size={18} />
            </Dialog.Close>
          </div>
          <Dialog.Description className="muted">
            {description}
          </Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
