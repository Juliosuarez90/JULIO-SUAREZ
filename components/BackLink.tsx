import Link from "next/link";

export function BackLink() {
  return (
    <Link href="/" className="inline-flex items-center gap-1 text-sm text-brand underline">
      <span aria-hidden="true">←</span> Volver al inicio
    </Link>
  );
}
