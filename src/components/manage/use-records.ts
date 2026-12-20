"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

export function useRecords<T>(kind: string) {
  const [records, setRecords] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let alive = true;
    api<T>("manage/" + kind)
      .then((rows) => {
        if (alive) setRecords(rows);
      })
      .catch((e) => {
        if (alive) setError(e.message);
      });
    return () => {
      alive = false;
    };
  }, [kind, version]);
  return { records, error, reload: () => setVersion((v) => v + 1) };
}

export function useMutation() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit<T = unknown>(
    action: string,
    values: Record<string, unknown> | FormData,
    onSuccess?: (response: T) => void,
  ) {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      const response = await api<T>("manage/" + action, values);
      onSuccess?.(response);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save changes.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, submit, reset: () => setError("") };
}
