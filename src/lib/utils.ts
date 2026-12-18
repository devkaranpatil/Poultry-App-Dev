import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The named font sizes from tailwind.config.ts (audit F14). */
const TYPE_SCALE = [
  "label-11", "label-12", "label-13", "copy-14", "copy-15", "body", "copy-16", "copy-17",
  "heading-28", "heading-32", "heading-35", "heading-40", "heading-42", "heading-45", "heading-49",
];

// Without this, tailwind-merge reads `text-label-12` as a text colour and drops it beside `text-muted-foreground`.
const twMerge = extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: TYPE_SCALE }] } } });

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Returns `path` only if it is a same-origin app path ("/farm?x=1"),
 * otherwise `fallback`. Rejects protocol-relative ("//evil") and backslash
 * ("/\\evil") forms that browsers resolve to another origin.
 */
export function safeRedirectPath(path: unknown, fallback = "/dashboard"): string {
  if (typeof path !== "string" || !path.startsWith("/")) return fallback;
  if (path.startsWith("//") || path.includes("\\")) return fallback;
  return path;
}
