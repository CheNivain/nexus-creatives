"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
export function Toast() {
  const [note, setNote] = useState<{ message: string; kind: string }>();
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    function show(e: Event) {
      setNote((e as CustomEvent).detail);
      clearTimeout(timeout);
      timeout = setTimeout(() => setNote(undefined), 4000);
    }
    window.addEventListener("nexus-toast", show);
    return () => {
      window.removeEventListener("nexus-toast", show);
      clearTimeout(timeout);
    };
  }, []);
  return note ? (
    <div role="status" className={"toast " + note.kind}>
      {note.message}
    </div>
  ) : null;
}
export function Theme() {
  return (
    <button
      className="btn ghost theme"
      aria-label="Toggle color theme"
      onClick={() => {
        const dark = document.documentElement.classList.toggle("dark");
        localStorage.setItem("theme", dark ? "dark" : "light");
      }}
    >
      <Sun size={18} />
      <Moon size={18} />
    </button>
  );
}
