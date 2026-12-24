"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";
import { useStartNavigation } from "@/components/app/shell/nav-pending";

type Props = ComponentProps<typeof NextLink>;

function hrefString(href: Props["href"]): string {
  if (typeof href === "string") return href;
  const path = href.pathname ?? "";
  return path || "";
}

/**
 * `next/link` that switches pages at once: when the click starts a navigation, the new page's
 * shimmer shows straight away instead of the old page waiting for the server (see nav-pending.tsx).
 * Use it everywhere in place of `next/link`.
 */
export default function Link({ onNavigate, ...props }: Props) {
  const start = useStartNavigation();
  return (
    <NextLink
      {...props}
      onNavigate={(e) => {
        let cancelled = false;
        const prevent = e.preventDefault.bind(e);
        e.preventDefault = () => {
          cancelled = true;
          prevent();
        };
        onNavigate?.(e);
        if (!cancelled && !props.target) start(hrefString(props.href));
      }}
    />
  );
}
