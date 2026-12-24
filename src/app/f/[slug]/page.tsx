import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicForm } from "@/components/forms/public-form";

export const metadata: Metadata = {
  title: "Form",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

/** Fill a form. Public forms need no sign-in; the questions load in the browser from the API. */
export default function FormPage() {
  return (
    <Suspense>
      <PublicForm />
    </Suspense>
  );
}
