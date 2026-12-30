import { cn } from "@/lib/utils";

/**
 * Label + control + hint/error. Pass `errorId` to the control as
 * aria-describedby when an error can appear.
 */
export default function Field({
  label,
  htmlFor,
  error,
  hint,
  optional = false,
  children,
  className,
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="text-sm font-medium text-ink">
          {label}
        </label>
        {optional ? <span className="text-xs text-ink-faint">Optional</span> : null}
      </div>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} role="alert" className="text-xs text-bad">
          {error}
        </p>
      ) : hint ? (
        <p id={`${htmlFor}-hint`} className="text-xs text-ink-faint">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
