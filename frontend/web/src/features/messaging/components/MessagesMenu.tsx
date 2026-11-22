'use client';

import { MessageSquare } from 'lucide-react';

import BarPopover from '../../../shared/layout/BarPopover';

/**
 * The bar's chat shortcut.
 *
 * Per the master plan (docs/plans/IIHUB_Development_Project_Plan.md §7 Phase 5,
 * §11 item 6) chat is the Collab-Service's **team chat**: one room per project
 * workspace over `WS /ws/chat/:projectId`, with Redis participants, unread
 * counters and pub/sub fan-out, built in S9–S10. It is not a personal DM inbox,
 * so this panel must not promise one.
 *
 * Until that ships, the panel is an honest empty state and the button carries no
 * unread count — the same rule as the bell: never show a number the platform
 * cannot back. When Collab lands, this becomes the conversation list (room name,
 * last message, unread count) and the count lives on the button.
 */
export default function MessagesMenu() {
  return (
    <BarPopover label="Messages" icon={MessageSquare} title="Messages">
      <div className="px-6 py-8 text-center">
        <span aria-hidden="true" className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
          <MessageSquare className="h-6 w-6" strokeWidth={1.8} />
        </span>
        <p className="mt-3 text-sm font-semibold text-ink">No conversations yet</p>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          Team chat lives inside each project workspace. Conversations and unread counts will appear here once
          workspaces are live.
        </p>
      </div>
    </BarPopover>
  );
}
