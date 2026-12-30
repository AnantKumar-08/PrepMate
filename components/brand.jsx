import Link from "next/link";
import { cn } from "@/lib/utils";

export function BrandMark({ className }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-accent/30 bg-gradient-to-br from-accent/20 via-panel-2 to-azure/10",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" strokeWidth="2.4" strokeLinecap="round">
        <path d="M6 18V11" className="stroke-accent" />
        <path d="M12 18V5" className="stroke-teal" />
        <path d="M18 18v-9" className="stroke-azure" />
      </svg>
    </span>
  );
}

export default function Brand({ href = "/", className, markClassName }) {
  return (
    <Link
      href={href}
      className={cn(
        "inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
        className,
      )}
      aria-label="PrepTrack home"
    >
      <BrandMark className={markClassName} />
      <span className="text-[15px] font-semibold tracking-tight text-ink">
        Prep<span className="text-accent">Track</span>
      </span>
    </Link>
  );
}
