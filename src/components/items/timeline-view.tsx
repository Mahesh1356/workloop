"use client";

// WL-84: split into ./timeline/* modules; this barrel keeps the original
// import path and public surface unchanged.
export { TimelineView } from "./timeline/view";
export type { TimelineCol, TimelineGroup, TimelineZoom } from "./timeline/model";
