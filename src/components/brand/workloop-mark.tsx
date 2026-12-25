import { MARK_PATH, MARK_VIEWBOX } from "@/lib/shared/brand-mark";
import { cn } from "@/lib/utils";

/**
 * The Workloop logo: two linked rounded loops, drawn in currentColor
 * (same shape as public/brand/logo-*.svg). Pass `title` where the logo
 * stands on its own; leave it out next to the word "Workloop".
 */
export function WorkloopMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} role={title ? "img" : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      {title ? <title>{title}</title> : null}
      <path d={MARK_PATH} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}

const TILE = {
  sm: "size-8 rounded-lg",
  md: "size-10 rounded-xl",
  lg: "size-12 rounded-xl",
} as const;
const MARK = { sm: "size-6", md: "size-7", lg: "size-9" } as const;

/**
 * The workspace's logo: the one an admin uploaded, or the Workloop logo by default.
 * Removing the uploaded logo brings the Workloop logo back.
 */
export function WorkspaceLogo({ src, size = "sm", className }: { src?: string | null; size?: keyof typeof TILE; className?: string }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={cn(TILE[size], "shrink-0 object-cover ring-1 ring-foreground/10", className)} />;
  }
  return (
    <span className={cn(TILE[size], "flex shrink-0 items-center justify-center bg-[#0c0c0e] text-white ring-1 ring-white/10", className)}>
      <WorkloopMark className={MARK[size]} />
    </span>
  );
}

/** URL of the uploaded workspace logo for signed-in pages, or null. */
export const workspaceLogoUrl = (logoPath: string | null | undefined) =>
  logoPath ? `/api/v1/workspace/logo?v=${encodeURIComponent(logoPath)}` : null;
