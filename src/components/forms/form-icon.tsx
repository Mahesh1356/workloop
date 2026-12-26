import type { CSSProperties } from "react";
import { ClipboardList } from "lucide-react";
import { hueColor } from "@/lib/shared/item-color";
import { cn } from "@/lib/utils";

/** A form's icon on a tile in the form's own colour (steady per form), the same everywhere it shows. */
export function FormIcon({ id, size = "md", className }: { id: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const box = { sm: "size-5 rounded [&_svg]:size-3", md: "size-8 rounded-md [&_svg]:size-4", lg: "size-9 rounded-lg [&_svg]:size-4.5" }[size];
  return (
    <span className={cn("tint inline-flex shrink-0 items-center justify-center border", box, className)} style={{ "--tint": hueColor(id) } as CSSProperties} aria-hidden>
      <ClipboardList />
    </span>
  );
}
