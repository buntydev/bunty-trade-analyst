import * as React from "react";
import { cn } from "@/lib/cn";

export function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label className={cn("text-[11px] uppercase tracking-[0.14em] text-muted", className)} {...props} />;
}
