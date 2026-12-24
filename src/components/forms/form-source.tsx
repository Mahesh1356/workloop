"use client";

import Link from "@/components/app/link";
import { ArrowUpRight, ClipboardList, Globe } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { UserAvatar } from "@/components/common/user-avatar";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { SOURCE_LABEL } from "@/lib/shared/forms";
import { BrandIcon } from "@/components/integrations/brand-icons";
import { FORM_TINT, FormBadge } from "./fill-fields";
import { useItemFormSource } from "./hooks";

/**
 * "From form" block on a ticket: which form, who sent it (or a public visitor),
 * when, where it was filled and, for the form's managers, a link to the response.
 */
export function FromFormBlock({ itemId, formId }: { itemId: string; formId: string | null | undefined }) {
  const { data: s, isPending } = useItemFormSource(itemId, !!formId);
  if (!formId) return null;
  if (isPending) return <Skeleton className="h-24 rounded-xl" />;
  if (!s) return null;
  return (
    <section className={`tint rounded-xl border p-3.5 ${FORM_TINT} [background-color:color-mix(in_oklab,var(--tint)_6%,transparent)]`} data-testid="from-form">
      <div className="flex items-center gap-2">
        <ClipboardList className="size-4" />
        <h3 className="text-sm font-medium text-foreground">From form</h3>
        {s.automatic ? <span className="text-xs text-muted-foreground">· created by the form</span> : null}
        {s.can_open && s.response_id ? (
          <Link href={`/forms/${s.form_id}?tab=responses&response=${s.response_id}`} className="ml-auto inline-flex items-center gap-0.5 text-xs font-medium text-foreground underline-offset-2 hover:underline">
            Open response <ArrowUpRight className="size-3.5" />
          </Link>
        ) : null}
      </div>
      <dl className="mt-3 grid grid-cols-[6rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[13px] text-foreground">
        <dt className="text-muted-foreground">Form</dt>
        <dd className="truncate font-medium">{s.form_title}{s.response_number ? <span className="font-normal text-muted-foreground"> · response #{s.response_number}</span> : null}</dd>
        <dt className="text-muted-foreground">Sent by</dt>
        <dd className="flex min-w-0 items-center gap-1.5">
          {s.submitted_by ? (
            <><UserAvatar user={s.submitted_by} size="xs" /><span className="truncate">{s.submitted_by.display_name}</span></>
          ) : s.sender_name && (s.source === "slack" || s.source === "teams") ? (
            <><BrandIcon brand={s.source} className="size-3.5" /><span className="truncate">{s.sender_name}</span><span className="text-muted-foreground">(no Workloop account)</span></>
          ) : s.public_visitor ? (
            <><Globe className="size-3.5 text-muted-foreground" /> Public visitor</>
          ) : (
            <span className="text-muted-foreground">Unknown (response deleted)</span>
          )}
        </dd>
        {s.submitted_at ? (
          <>
            <dt className="text-muted-foreground">Sent</dt>
            <dd title={formatMoment(s.submitted_at)}>{relativeTime(s.submitted_at)}</dd>
          </>
        ) : null}
        <dt className="text-muted-foreground">Filled in</dt>
        <dd>{SOURCE_LABEL[s.source] ?? "Web form"}</dd>
      </dl>
    </section>
  );
}

export { FormBadge };
