"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { AppDocEditor } from "@/components/docs/app-doc-editor";

export default function AppDocEditorPage() {
  return (
    <Suspense>
      <EditorRoute />
    </Suspense>
  );
}

function EditorRoute() {
  const { id } = useParams<{ id: string }>();
  return <AppDocEditor key={id} docId={id} />;
}
