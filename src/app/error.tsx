"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="auth-frame">
      <div className="panel stack">
        <h1>We couldn’t load this page</h1>
        <p>Check your connection or database configuration.</p>
        <button className="btn" onClick={reset}>
          Try again
        </button>
      </div>
    </main>
  );
}
