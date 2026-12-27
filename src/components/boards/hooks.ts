"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { del, get, patch, post, put } from "@/lib/client/api";
import type { CustomColumn } from "@/lib/shared/combined-board";
import type { BoardRow, CombinedBoardData, Shares } from "./types";

export const bk = {
  list: ["boards"] as const,
  one: (id: string) => ["boards", id] as const,
};

/** My combined boards and those shared with me. */
export function useBoards() {
  return useQuery({ queryKey: bk.list, queryFn: ({ signal }) => get<{ boards: BoardRow[] }>("/boards", signal).then((r) => r.boards), staleTime: 60_000 });
}

export function useCombinedBoard(id: string, paused = false) {
  return useQuery({
    queryKey: bk.one(id),
    queryFn: ({ signal }) => get<CombinedBoardData>(`/boards/${id}`, signal),
    refetchInterval: paused ? false : 30_000,
  });
}

export type NewBoard = { name: string; wql: string; project_id: string | null; columns?: CustomColumn[] | null; swimlane?: BoardRow["swimlane"] };

export function useCreateBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: NewBoard) => post<{ board: BoardRow }>("/boards", b).then((r) => r.board),
    onSuccess: () => void qc.invalidateQueries({ queryKey: bk.list }),
  });
}

export type BoardPatch = Partial<Pick<BoardRow, "name" | "wql" | "project_id" | "columns" | "swimlane">> & { version: number };

export function useUpdateBoard(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: BoardPatch) => patch<{ board: BoardRow }>(`/boards/${id}`, p).then((r) => r.board),
    onSuccess: (saved) => {
      // Show the new name, columns or rows at once; the tickets reload behind it (the query may have changed).
      qc.setQueryData<CombinedBoardData>(bk.one(id), (cur) => (cur ? { ...cur, board: { ...cur.board, ...saved } } : cur));
      void qc.invalidateQueries({ queryKey: bk.list });
      void qc.invalidateQueries({ queryKey: bk.one(id) });
    },
  });
}

export function useDeleteBoard() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => del(`/boards/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: bk.list }),
  });
}

export function useShareBoard(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (s: Shares) => put<{ shares: Shares }>(`/boards/${id}/shares`, s).then((r) => r.shares),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: bk.list });
      void qc.invalidateQueries({ queryKey: bk.one(id) });
    },
  });
}
