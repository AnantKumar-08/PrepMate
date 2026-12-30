import { cn } from "@/lib/utils";
import { fieldClass } from "@/components/ui/input";

export default function Textarea({ className, rows = 4, ...props }) {
  return <textarea rows={rows} className={cn(fieldClass, "py-2.5 leading-relaxed", className)} {...props} />;
}
