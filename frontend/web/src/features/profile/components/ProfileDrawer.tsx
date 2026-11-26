import { useEffect } from 'react';

import ConnectButton from '../../relationship/components/ConnectButton';
import MessageButton from '../../messaging/components/MessageButton';
import Glyph from '../../../shared/ui/Glyph';
import ProfilePanel from './ProfilePanel';

/**
 * The prototype's profile side panel: slides in from the left over a dimmed
 * backdrop. The shell owns open/closed and Esc; this draws it and closes on
 * the X or a click outside.
 *
 * With no `user` it is the account's own panel. With `user` it shows another
 * person's profile in the exact same drawer - the one panel style everywhere:
 * their details only, the Resume copilot and the Activity log stay private
 * (ProfilePanel renders those exclusively for the owner).
 */
export default function ProfileDrawer(
  { onClose, user, connectable = false }: {
    onClose: () => void;
    user?: import('./ProfilePanel').DrawerUser;
    /** Another individual: a small Connect next to their name. */
    connectable?: boolean;
  },
) {
  // Esc closes it here too, not just in the shell: the drawer is also opened
  // standalone (the post card's author drawer), where no shell listens.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div aria-hidden="true" onClick={onClose} className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-sm" />
      <aside
        role="dialog"
        aria-label={user ? `${user.name}'s profile` : 'My Profile'}
        className="app-drawer-in fixed inset-y-0 left-0 z-[70] flex w-80 max-w-[85vw] flex-col overflow-clip bg-slate-50 shadow-2xl"
      >
        {/* The shell clips; the inner column scrolls. `min-h-0` lets this flex child
            shrink below its content's natural height so overflow-y actually has a
            smaller viewport to scroll - the same pattern every other scrolling
            dialog here uses (ProfileEditor, ExportResumeDialog). `overscroll-contain`
            keeps wheel events from chaining to the feed behind the drawer.

            `relative` here and `overflow-clip` (not `-hidden`) on the shell: the
            resume card's hidden file input is `sr-only` (absolute). Without a
            positioned column it belonged to the shell, so it sat outside the
            scrolling column; when the browser refocused it after a file was
            picked, it scrolled the SHELL to reach it and the drawer showed an
            empty white panel. Now it lives inside the column, and a clipped
            shell can never be scrolled. */}
        <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain p-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center justify-between pb-1">
          <span className="flex items-center gap-1.5 text-sm font-black text-[#0F172A]">
            <svg viewBox="0 0 24 24" className="h-4 w-4 text-indigo-600" fill="currentColor" aria-hidden="true">
              <path d="M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1zm6 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm-4 9h8v-.5A3.5 3.5 0 0 0 12.5 12h-1A3.5 3.5 0 0 0 8 15.5V16z" />
            </svg>
            {user ? 'Profile' : 'My Profile'}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close profile panel"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-slate-400 transition-all hover:bg-slate-200 hover:text-slate-600"
          >
            <Glyph d="M6 6l12 12M18 6L6 18" className="h-4 w-4" />
          </button>
        </div>
        {user ? (
          <ProfilePanel
            user={user}
            action={
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                {connectable && user.id ? <ConnectButton userId={user.id} name={user.name} size="sm" /> : null}
                <MessageButton
                  userId={connectable ? user.id || undefined : undefined}
                  href={connectable ? undefined : '/messages'}
                  name={user.name}
                  iconOnly
                />
              </div>
            }
          />
        ) : (
          <ProfilePanel />
        )}
        </div>
      </aside>
    </>
  );
}
