import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export default function Spinner({ className, label = "Loading" }) {
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <Loader2 className={cn("h-4 w-4 animate-spin text-accent", className)} aria-hidden="true" />
      <span className="sr-only">{label}</span>
    </span>
  );
}
