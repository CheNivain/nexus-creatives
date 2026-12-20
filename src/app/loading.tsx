export default function Loading() {
  return (
    <div
      className="simple-page stack animate-pulse"
      role="status"
      aria-label="Loading"
    >
      <div className="h-9 w-52 rounded bg-[var(--border)]" />
      <div className="h-32 rounded-xl bg-[var(--border)]" />
      <div className="h-80 rounded-xl bg-[var(--border)]" />
    </div>
  );
}
