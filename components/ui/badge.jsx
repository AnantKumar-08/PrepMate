import { cn } from "@/lib/utils";

const variants = {
  neutral: "border-line bg-panel-2 text-ink-muted",
  accent: "border-accent/30 bg-accent/10 text-accent",
  success: "border-ok/30 bg-ok/10 text-ok",
  warning: "border-warn/30 bg-warn/10 text-warn",
  danger: "border-bad/30 bg-bad/10 text-bad",
  outline: "border-line bg-transparent text-ink-muted",
};

export default function Badge({ variant = "neutral", className, ...props }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium tracking-wide",
        variants[variant] ?? variants.neutral,
        className,
      )}
      {...props}
    />
  );
}
