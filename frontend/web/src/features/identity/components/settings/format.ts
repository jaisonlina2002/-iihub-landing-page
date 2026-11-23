/** Small display helpers shared by the Settings page and the account cards. */

export const formatSize = (bytes: number) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** The date in the person's chosen style and time zone; empty when missing or invalid (never "Invalid Date"). */
export { formatDate } from "@/shared/utils/preferences";
