import { cn } from "@/lib/utils";

export default function Progress({ value = 0, className, barClassName, label }) {
  const clamped = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped)}
      aria-label={label}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-white/[0.06]", className)}
    >
      <div
        className={cn(
          "h-full rounded-full bg-gradient-to-r from-teal to-accent transition-[width] duration-500",
          barClassName,
        )}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
