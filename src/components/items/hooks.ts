"use client";

// WL-86: split into ./hooks/* modules; this barrel keeps the original
// import path and public surface unchanged.
export { itemKeys, filtersToQuery, useProjectMeta, useItems, useItem, patchItemInCaches } from "./hooks/queries";
export { useUpdateItem, usePendingItemFields, usePendingItem, useCreateItem, useBulkUpdate } from "./hooks/update";
export type { UpdateItemInput, CreateItemInput, BulkInput } from "./hooks/update";
export { useTrashItem, useRestoreItem, useCommentMutations, useLinkMutations, useWatch, useOlderActivity, useMyWork, useMyWorkList, useNotifications, useMarkRead } from "./hooks/mutations";
export type { MyWorkSprint } from "./hooks/mutations";
export { useProjectLinks, useWorkload, useWorkloadMutations, useSavedViews, useSavedViewMutations, useCreateLabel } from "./hooks/views";
export type { CapacityRow, TimeOff, WorkloadData } from "./hooks/views";
