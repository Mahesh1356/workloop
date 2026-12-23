"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { WorkloopMark } from "@/components/app/shell/app-sidebar";

type Brand = { name: string | null; logo: string | null };

/** The company's logo and name on the sign-in pages, or the Workloop mark when no logo is set. */
export function AuthBrand() {
  const [brand, setBrand] = useState<Brand | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/api/v1/public/brand")
      .then((r) => (r.ok ? r.json() : null))
      .then((b: Brand | null) => { if (live) setBrand(b ?? { name: null, logo: null }); })
      .catch(() => { if (live) setBrand({ name: null, logo: null }); });
    return () => { live = false; };
  }, []);

  const showLogo = !!brand?.logo && !logoFailed;
  return (
    <Link href="/" className="relative mb-6 flex min-h-10 items-center gap-2.5 text-sm font-semibold">
      {showLogo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/v1/public/brand/logo?v=${brand!.logo}`}
          alt=""
          className="size-10 rounded-xl object-cover ring-1 ring-foreground/10"
          onError={() => setLogoFailed(true)}
        />
      ) : (
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <WorkloopMark className="size-4" />
        </span>
      )}
      <span className={showLogo ? "text-base" : undefined}>{brand === null ? "\u00a0" : brand.name || "Workloop"}</span>
    </Link>
  );
}
