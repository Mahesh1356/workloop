"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Spinner } from "@/components/ui/spinner";

/** Entry: send people to setup on a fresh deploy, otherwise into the app. */
export default function Home() {
  const router = useRouter();
  useEffect(() => {
    fetch("/api/v1/setup/status")
      .then((r) => r.json())
      .then((s) => router.replace(!s.configured || !s.hasOwner ? "/setup" : "/my-work"))
      .catch(() => router.replace("/my-work"));
  }, [router]);
  return (
    <div className="flex min-h-svh items-center justify-center">
      <Spinner />
    </div>
  );
}
