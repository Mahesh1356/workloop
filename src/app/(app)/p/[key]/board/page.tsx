"use client";

import { useParams } from "next/navigation";
import { BoardView } from "@/components/planning/board";

export default function BoardPage() {
  const { key } = useParams<{ key: string }>();
  return <BoardView key={key} projectKey={decodeURIComponent(key).toUpperCase()} />;
}
