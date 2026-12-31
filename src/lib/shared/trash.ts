/** How long things stay in the trash before they are deleted for good. */
export const TRASH_DAYS = 30;

/** When something moved to the trash at `deletedAt` is due to be deleted for good. */
export function purgeDate(deletedAt: string | Date): Date {
  return new Date(new Date(deletedAt).getTime() + TRASH_DAYS * 864e5);
}
