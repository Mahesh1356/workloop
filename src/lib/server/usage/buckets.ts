import { BUCKETS, LISTS } from "./catalog";

/**
 * Turns exact numbers into the ranges the catalog allows (see BUCKETS in catalog.ts),
 * so sizes leave the server as "201_1k", not as an exact count.
 */

type Size = (typeof BUCKETS.size)[number];

export function sizeBucket(n: number): Size {
  if (n <= 0) return "0";
  if (n === 1) return "1";
  if (n <= 5) return "2_5";
  if (n <= 20) return "6_20";
  if (n <= 50) return "21_50";
  if (n <= 200) return "51_200";
  if (n <= 1_000) return "201_1k";
  if (n <= 10_000) return "1k_10k";
  if (n <= 100_000) return "10k_100k";
  return "gt_100k";
}

const MB = 1024 * 1024;
export function storageBucket(bytes: number): (typeof BUCKETS.storage)[number] {
  if (bytes < 100 * MB) return "lt_100mb";
  if (bytes < 1024 * MB) return "100mb_1gb";
  if (bytes < 10 * 1024 * MB) return "1_10gb";
  if (bytes < 100 * 1024 * MB) return "10_100gb";
  return "gt_100gb";
}

export function perProjectBucket(avg: number): (typeof BUCKETS.per_project)[number] {
  if (avg <= 0) return "0";
  if (avg <= 3) return "1_3";
  if (avg <= 6) return "4_6";
  if (avg <= 10) return "7_10";
  return "gt_10";
}

export function percentBucket(pct: number): (typeof BUCKETS.percent)[number] {
  if (pct <= 0) return "0";
  if (pct <= 25) return "1_25";
  if (pct <= 50) return "26_50";
  if (pct <= 75) return "51_75";
  return "76_100";
}

/** Page loads and API answers. */
export function loadBucket(ms: number): (typeof BUCKETS.load)[number] {
  if (ms < 1000) return "lt_1s";
  if (ms < 2000) return "1_2s";
  if (ms < 4000) return "2_4s";
  return "gt_4s";
}

const DAY = 86_400_000;
/** Time from a ticket's creation to Done. */
export function durationBucket(ms: number): (typeof BUCKETS.duration)[number] {
  if (ms < DAY) return "lt_1d";
  if (ms < 3 * DAY) return "1_3d";
  if (ms < 7 * DAY) return "3_7d";
  if (ms < 28 * DAY) return "1_4w";
  return "gt_4w";
}

/** Share of a sprint's tickets that were done when it closed. */
export function sprintBucket(pct: number): (typeof BUCKETS.sprint)[number] {
  if (pct < 50) return "lt_50";
  if (pct <= 80) return "50_80";
  return "gt_80";
}

export type AiApp = (typeof LISTS.ai_app)[number];

/** Which AI app a connected app's self-chosen name is, from a fixed list (never the name itself). */
export function aiAppFromName(name: string | null | undefined): AiApp {
  const n = (name ?? "").toLowerCase();
  if (/claude|anthropic/.test(n)) return "claude";
  if (/chatgpt|openai/.test(n)) return "chatgpt";
  if (/cursor/.test(n)) return "cursor";
  if (/copilot|vs ?code|visual studio/.test(n)) return "copilot";
  return "other_app";
}

/** How long ago the workspace was set up, as of `day` (YYYY-MM-DD). */
export function ageBucket(createdAt: string, day: string): string {
  const days = (Date.parse(`${day}T23:59:59Z`) - Date.parse(createdAt)) / 86_400_000;
  if (!(days >= 0) || days < 30) return "lt_1m";
  if (days < 91) return "1_3m";
  if (days < 182) return "3_6m";
  if (days < 365) return "6_12m";
  return "gt_1y";
}
