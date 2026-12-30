"use client";

// WL-86: split into ./workload/* modules; this barrel keeps the original
// import path and public surface unchanged.
export type { WorkloadUnit } from "./workload/model";
export { WorkloadView } from "./workload/view";
