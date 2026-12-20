import Link from "next/link";
export function Mark({ size = 34 }: { size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
    >
      <path d="M2 36V11l8.5-6L29 27V5h9v25l-8.5 6L11 14v22Z" fill="#6347f4" />
      <path d="M2 11l9 3v22H2z" fill="#452cc1" />
      <path d="M29 5h9v25l-9-3z" fill="#8068ff" />
    </svg>
  );
}
export function Brand() {
  return (
    <Link href="/" className="brand">
      <Mark />
      Nexus Creatives
    </Link>
  );
}
