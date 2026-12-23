import { AuthBrand } from "@/components/auth/auth-brand";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="relative flex min-h-svh flex-col items-center justify-center bg-muted/30 p-4">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--foreground)_4%,transparent),transparent_55%)]" />
      <AuthBrand />
      <div className="relative w-full max-w-sm">{children}</div>
      <p className="relative mt-8 text-xs text-muted-foreground">Workloop · Open source · Your data stays in your own Supabase</p>
    </div>
  );
}
