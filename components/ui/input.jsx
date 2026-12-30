import { cn } from "@/lib/utils";

/** Shared visual style for text inputs, selects and textareas. */
export const fieldClass =
  "w-full rounded-lg border border-line bg-panel/80 px-3 text-sm text-ink placeholder:text-ink-faint transition-colors focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-60 aria-invalid:border-bad/70 aria-invalid:ring-bad/20";

export default function Input({ className, type = "text", ...props }) {
  return <input type={type} className={cn(fieldClass, "h-10", className)} {...props} />;
}
