"use client";

import { useEffect } from "react";
import { useMe } from "@/lib/client/hooks";

const UUID = /^[0-9a-f-]{36}$/i;

/**
 * Mentions of the signed-in person stand out (yellow) in every description, comment and doc.
 * The colours live in globals.css (--mention-me-*); this only adds the rule for their id.
 * It goes into <head> after the page has loaded, so server and browser HTML stay the same.
 */
export function MentionMeStyle() {
  const id = useMe().data?.user.user_id;
  useEffect(() => {
    if (!id || !UUID.test(id)) return;
    const el = document.createElement("style");
    el.dataset.wlMentionMe = "";
    el.textContent = `.wl-mention[data-kind="user"][data-id="${id}"]{background:var(--mention-me-bg);color:var(--mention-me-fg)}`;
    document.head.appendChild(el);
    return () => el.remove();
  }, [id]);
  return null;
}
