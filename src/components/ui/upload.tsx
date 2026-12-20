"use client";
import { useEffect, useRef, useState } from "react";
import { CloudUpload, FileText, X } from "lucide-react";
import { toast } from "@/lib/api";
const pilot = process.env.NEXT_PUBLIC_PILOT === "1";
function Thumb({ file }: { file: File }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    const url = URL.createObjectURL(file);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return src && file.type.startsWith("image/") ? (
    <img
      width={44}
      height={44}
      style={{ height: 44, objectFit: "cover", borderRadius: 6 }}
      alt=""
      src={src}
    />
  ) : (
    <FileText size={22} />
  );
}
export function Upload({
  files,
  onChange,
  multiple = true,
  accept = "image/jpeg,image/png,image/webp,application/pdf",
}: {
  files: File[];
  onChange: (files: File[]) => void;
  multiple?: boolean;
  accept?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  function pick(list: FileList | null) {
    if (!list?.length) return;
    const selected = Array.from(list);
    const next = multiple ? [...files, ...selected] : selected.slice(0, 1);
    if (
      pilot &&
      next.reduce((total, file) => total + file.size, 0) > 3 * 1048576
    )
      return toast("Choose files totalling 3 MB or less.", "error");
    if (
      selected.some(
        (f) =>
          !accept
            .split(",")
            .some(
              (a) =>
                a.trim() === f.type ||
                f.name.toLowerCase().endsWith(a.trim()) ||
                (a === "image/*" && f.type.startsWith("image/")),
            ) ||
          !f.size ||
          f.size > 25 * 1048576,
      )
    )
      return toast("Check the file type and size.", "error");
    onChange(next);
  }
  return (
    <div className="stack">
      <input
        style={{ display: "none" }}
        type="file"
        accept={accept}
        ref={ref}
        multiple={multiple}
        onChange={(e) => {
          pick(e.target.files);
          e.target.value = "";
        }}
      />
      <button
        type="button"
        className="drop-area"
        data-over={over}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          pick(e.dataTransfer.files);
        }}
        onClick={() => ref.current?.click()}
      >
        <CloudUpload size={25} />
        <span>
          Drop {multiple ? "files" : "a file"} here or <b>browse</b>
        </span>
        <small>
          {accept.includes("pdf") || accept.includes("PDF") ? "PDF, " : ""}JPG,
          PNG or WebP{pilot && " · 3 MB total"}
        </small>
      </button>
      {files.map((file, i) => (
        <div key={i} className="row">
          <Thumb file={file} />
          <span style={{ overflowWrap: "anywhere", flex: 1 }}>{file.name}</span>
          <button
            type="button"
            aria-label={"Remove " + file.name}
            className="btn sm ghost"
            onClick={() => onChange(files.filter((_, j) => i !== j))}
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}
