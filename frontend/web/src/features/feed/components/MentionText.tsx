import { Fragment } from "react";

import UserLink from "../../profile/components/UserLink";

/**
 * Same rule as the server (mentionHandles in engagement.service.ts): "@" at
 * the start or after a character that cannot be part of a username, then a
 * username (lowercase letter first, 3-30 of letters, digits, "." and "_").
 */
const MENTION = /(^|[^A-Za-z0-9._@])@([A-Za-z][A-Za-z0-9._]{2,29})/g;

/**
 * Text with its "@username" mentions as profile links. Only handles the server
 * confirmed (`mentions`: real, active accounts the reader may see) become
 * links; anything else that starts with "@" stays plain text, so an email
 * address or a made-up handle never turns into a link.
 */
export default function MentionText({ text, mentions }: { text: string; mentions: readonly string[] }) {
  if (mentions.length === 0) return <>{text}</>;
  const known = new Set(mentions.map((m) => m.toLowerCase()));
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of Array.from(text.matchAll(MENTION))) {
    const lead = match[1] ?? "";
    const raw = match[2] ?? "";
    const handle = raw.replace(/\.+$/, "");
    if (!known.has(handle.toLowerCase())) continue;
    const at = (match.index ?? 0) + lead.length;
    parts.push(<Fragment key={`t${at}`}>{text.slice(last, at)}</Fragment>);
    parts.push(
      <UserLink key={`m${at}`} username={handle.toLowerCase()} className="font-semibold text-primary">
        @{handle}
      </UserLink>,
    );
    last = at + 1 + handle.length;
  }
  parts.push(<Fragment key="end">{text.slice(last)}</Fragment>);
  return <>{parts}</>;
}
