import Link from "next/link";
import Brand from "@/components/brand";
import { buttonClass } from "@/components/ui/button";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center bg-canvas px-4 text-center">
      <div aria-hidden="true" className="bg-grid pointer-events-none absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_center,black,transparent_70%)]" />
      <div className="relative">
        <Brand className="mb-8" />
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-accent">404</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          This page does not exist
        </h1>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-muted">
          The address may be wrong, or the page may have moved.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
          <Link href="/" className={buttonClass({})}>
            Go to home
          </Link>
          <Link href="/dashboard" className={buttonClass({ variant: "secondary" })}>
            Open dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
