"use client";

import { useEffect } from "react";
import { PluginKey } from "@tiptap/pm/state";
import type { SuggestionOptions } from "@tiptap/suggestion";
import { get } from "@/lib/client/api";
import { usePeople } from "@/lib/client/hooks";
import type { PersonLite } from "@/lib/client/types";
import { MentionList, type MentionItem } from "./mention-list";
import { popupRender, type ListHandle } from "./slash-menu";

type SearchHit = { type: string; id: string; key: string | null; title: string };

/** People for @mentions, shared by every editor (refreshed by whichever editor last saw the list). */
let mentionPeople: PersonLite[] = [];

/** Keeps the @mention people list fresh; call once in each editor component. */
export function useMentionPeople() {
  const { data: people } = usePeople();
  useEffect(() => {
    if (people?.length) mentionPeople = people;
  }, [people]);
}

const MentionPopup = (props: { items: MentionItem[]; command: (i: MentionItem) => void; char: string } & React.RefAttributes<ListHandle>) => <MentionList {...props} />;

/** "@" suggests people, "#" suggests tickets. `name` keeps plugin keys unique per kind of editor. */
export function mentionSuggestions(name: string): Omit<SuggestionOptions<MentionItem>, "editor">[] {
  return [
    {
      char: "@",
      pluginKey: new PluginKey(`${name}-mention-user`),
      items: ({ query }) => {
        const q = query.toLowerCase();
        return mentionPeople
          .filter((p) => !q || p.display_name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q))
          .slice(0, 8)
          .map((p) => ({ id: p.user_id, label: p.display_name, kind: "user" as const, detail: p.email, avatar_path: p.avatar_path }));
      },
      render: popupRender(MentionPopup, { char: "@" }),
    },
    {
      char: "#",
      pluginKey: new PluginKey(`${name}-mention-item`),
      items: async ({ query }) => {
        if (!query.trim()) return [];
        try {
          const r = await get<{ results: SearchHit[] }>(`/search?q=${encodeURIComponent(query)}&limit=8`);
          return r.results.filter((h) => h.type === "work_item" && h.key).map((h) => ({ id: h.id, label: h.key!, kind: "item" as const, detail: h.title }));
        } catch {
          return [];
        }
      },
      render: popupRender(MentionPopup, { char: "#" }),
    },
  ];
}
