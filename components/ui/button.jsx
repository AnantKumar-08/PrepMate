import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const base =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:pointer-events-none disabled:opacity-50";

const variants = {
  primary:
    "bg-accent font-semibold text-[#04141a] hover:bg-cyan-300 shadow-[0_8px_24px_-14px_rgba(34,211,238,0.7)]",
  secondary:
    "border border-line bg-panel-2 text-ink hover:border-line-strong hover:bg-[#16202c]",
  outline: "border border-line bg-transparent text-ink hover:bg-panel-2",
  ghost: "text-ink-muted hover:bg-panel-2 hover:text-ink",
  danger: "bg-bad font-semibold text-[#1c0509] hover:bg-rose-300",
  link: "text-accent underline-offset-4 hover:text-cyan-300 hover:underline",
};

const sizes = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4",
  lg: "h-11 px-5 text-[15px]",
  icon: "h-9 w-9",
};

/**
 * Class names for elements that should look like a button (for example a Link).
 */
export function buttonClass({ variant = "primary", size = "md", className } = {}) {
  return cn(base, variants[variant] ?? variants.primary, sizes[size] ?? sizes.md, className);
}

export default function Button({
  variant = "primary",
  size = "md",
  className,
  loading = false,
  disabled,
  children,
  type = "button",
  ...props
}) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
