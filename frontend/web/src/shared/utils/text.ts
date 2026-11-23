/** Small text helpers shared by the screens that draw a person's name. */

/** The initials a name falls back to when there is no photo: "AP" of "Asha Priya". */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "·";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
