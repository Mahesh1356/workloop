"use client";

import { use } from "react";
import { FormEditor } from "@/components/forms/form-editor";

export default function FormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <FormEditor id={id} />;
}
