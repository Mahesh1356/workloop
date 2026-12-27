import type { ReactNode } from "react";
import { Clock, Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** A titled group on the Projects, Docs and Forms pages (Starred, Recently opened, All …). */
export function ListGroup({ title, count, icon, children, className }: { title: string; count?: number; icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-3", className)} aria-label={title}>
      <h2 className="flex items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase [&_svg]:size-3.5">
        {icon}
        {title}
        {count !== undefined ? <span className="rounded-full bg-muted px-1.5 font-medium tabular-nums normal-case">{count}</span> : null}
      </h2>
      {children}
    </section>
  );
}

export const StarredIcon = () => <Star className="fill-current text-star" />;
export const RecentIcon = () => <Clock />;
