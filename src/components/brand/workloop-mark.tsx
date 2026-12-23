import { MARK_SEGMENTS, MARK_STROKE, MARK_VIEWBOX } from "@/lib/shared/brand-mark";
import { cn } from "@/lib/utils";

/**
 * The Workloop logo: a ring of 12 segments fading around the circle, drawn in currentColor
 * (same shapes as public/brand/logo-*.svg). It never spins, so it doesn't read as a loader.
 */
export function WorkloopMark({ className }: { className?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} aria-hidden>
      {MARK_SEGMENTS.map((s, i) => (
        <path key={i} d={s.d} fill="currentColor" stroke="currentColor" strokeWidth={MARK_STROKE} strokeLinejoin="round" opacity={s.opacity} />
      ))}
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
