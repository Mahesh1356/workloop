"use client";

import { use } from "react";
import { CombinedBoard } from "@/components/boards/combined-board";

export default function CombinedBoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <CombinedBoard id={id} />;
}
