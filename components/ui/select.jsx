import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { fieldClass } from "@/components/ui/input";

export default function Select({ className, children, ...props }) {
  return (
    <div className={cn("relative", className)}>
      <select className={cn(fieldClass, "h-10 appearance-none pr-9")} {...props}>
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
        aria-hidden="true"
      />
    </div>
  );
}
