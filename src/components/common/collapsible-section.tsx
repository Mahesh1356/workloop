import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

/** A titled section that starts closed, for archived and trashed things below the live ones (Projects, Forms). */
export function CollapsibleSection({ icon, title, count, hint, children }: { icon: ReactNode; title: string; count: number; hint?: string; children: ReactNode }) {
  return (
    <Collapsible className="space-y-3">
      <CollapsibleTrigger className="group flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground [&>svg]:size-4">
        <ChevronRight className="transition-transform group-data-[state=open]:rotate-90" />
        {icon}
        {title}
        <span className="rounded-full bg-muted px-1.5 text-xs tabular-nums">{count}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2">
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
