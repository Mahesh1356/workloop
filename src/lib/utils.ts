import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

/** Knows the app's own text sizes (text-3xs, text-2xs, text-ui) so they aren't mistaken for colours. */
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["3xs", "2xs", "ui"] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
