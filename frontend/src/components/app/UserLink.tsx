import Link from "next/link";
import type { ReactNode } from "react";

/** The profile page for a username: the app's one profile route. */
export function profileHref(username: string): string {
  return `/profile/${encodeURIComponent(username)}`;
}

/**
 * A person's name (or "@handle") that opens their profile. Without a username
 * (an account that has none, a deleted review) it is plain text, so nothing
 * ever links to a page that cannot exist. Long names break instead of
 * pushing the layout wider.
 */
export default function UserLink({
  username,
  children,
  className = "",
}: {
  username: string | null | undefined;
  children: ReactNode;
  className?: string;
}) {
  if (!username) return <span className={`break-words ${className}`}>{children}</span>;
  return (
    <Link
      href={profileHref(username)}
      title={`@${username}`}
      className={`break-words rounded hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${className}`}
    >
      {children}
    </Link>
  );
}
