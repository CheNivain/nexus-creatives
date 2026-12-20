"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import css from "./manage.module.css";

export function dateLabel(date: string | null, withTime = false) {
  if (!date) return "—";
  return new Date(date).toLocaleString("en-GB", {
    dateStyle: "medium", timeStyle: withTime ? "short" : undefined, timeZone: "Asia/Colombo"
  });
}

export function PageTitle({ title, children }: {title: string; children?: ReactNode}) {
  return <header className={css.head}><h1>{title}</h1>{children}</header>;
}

export function Notice({ children, error }: {children?: ReactNode; error?: boolean}) {
  return children ? (
    <p className={error ? css.error : css.notice} role={error ? "alert" : "status"}>{children}</p>
  ) : null;
}

export function Meter({ name, value, max, label }: {
  name: string;
  value: number;
  max: number;
  label?: string;
}) {
  return <div className={css.meter}>
    <div><strong>{name}</strong><span>{label || `${value} of ${max}`}</span></div>
    <progress aria-label={name} max={max} value={Math.min(value, max)}
      className={value >= max ? css.full : undefined}/>
  </div>;
}

export function Modal({ title, children, onDismiss }: {
  title: string;
  children: ReactNode;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} aria-label={title} className={css.modal} onCancel={onDismiss}>
    <div className={css.head}>
      <h2>{title}</h2>
      <button type="button" onClick={onDismiss} aria-label="Close dialog"><X size={18}/></button>
    </div>
    {children}
  </dialog>;
}

type Order<T> = (item: T) => string | number;
type Field<T> = {label: string; render: (item: T) => ReactNode; order?: Order<T>};

export function Directory<T extends {id: string}>({
  records, fields, filter, placeholder, empty
}: {
  records: T[];
  fields: Field<T>[];
  filter: (item: T) => string;
  placeholder: string;
  empty: string;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState({index: -1, desc: false});
  const [page, setPage] = useState(0);
  const results = records.filter(item => filter(item).toLowerCase().includes(query.trim().toLowerCase()));
  const order = fields[sort.index]?.order;
  if (order) {
    const collator = new Intl.Collator("en", {numeric: true, sensitivity: "base"});
    results.sort((a, b) => (sort.desc ? -1 : 1) * collator.compare(String(order(a)), String(order(b))));
  }
  const size = 12;
  const lastPage = Math.max(0, Math.ceil(results.length / size) - 1);
  const current = Math.min(lastPage, page);

  return (
    <div className={css.directory}>
      <label className={css.search}>
        <Search size={16}/>
        <input type="search" value={query} placeholder={placeholder} aria-label={placeholder}
          onChange={e => {setQuery(e.target.value); setPage(0);}}/>
      </label>
      <table>
        <thead><tr>
          {fields.map(({label, order}, index) => <th key={label}
            aria-sort={index === sort.index ? (sort.desc ? "descending" : "ascending") : undefined}>
            {order ? <button type="button" onClick={() => {
              setSort({index, desc: sort.index === index && !sort.desc});
              setPage(0);
            }}>{label}{sort.index === index && (sort.desc ? <ArrowDown size={13}/> : <ArrowUp size={13}/>)}</button> : label}
          </th>)}
        </tr></thead>
        <tbody>{results.slice(current * size, (current + 1) * size).map(row =>
          <tr key={row.id}>{fields.map(field => <td key={field.label} data-title={field.label}>{field.render(row)}</td>)}</tr>
        )}</tbody>
      </table>
      {!results.length && <p className={css.empty}>{query ? "No matches. Try a different search." : empty}</p>}
      {lastPage > 0 && <footer>
        <div>{results.length} results · Page {current + 1} of {lastPage + 1}</div>
        <div className={css.buttons}>
          <button type="button" aria-label="Previous page" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft/></button>
          <button type="button" aria-label="Next page" disabled={current === lastPage} onClick={() => setPage(current + 1)}><ChevronRight/></button>
        </div>
      </footer>}
    </div>
  );
}

export function Waiting({ error }: {error?: string}) {
  return error ? (
    <div className={css.card}>
      <Notice error>{error}</Notice>
      <button type="button" className="btn" onClick={() => location.reload()}>Try again</button>
    </div>
  ) : <div className={css.skeleton} role="status" aria-label="Loading"><span/><span/><span/></div>;
}
