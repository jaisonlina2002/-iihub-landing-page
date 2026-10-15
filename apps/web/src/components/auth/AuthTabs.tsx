'use client';

import { useRef, type KeyboardEvent } from 'react';

/** The two registration tracks the sign-up screen can show. */
export type AuthTabId = 'individual' | 'organization';

export interface AuthTabsProps {
  /** Which track is currently rendered. */
  active: AuthTabId;
  /** Called with the newly selected track. */
  onChange: (tab: AuthTabId) => void;
}

const TABS: ReadonlyArray<{ id: AuthTabId; label: string; hint: string }> = [
  { id: 'individual', label: 'Individual User', hint: 'Student, researcher, mentor' },
  { id: 'organization', label: 'Organization User', hint: 'University, company, incubator' },
];

/**
 * Segmented control at the top of `/signup` that picks between the two
 * registration tracks.
 *
 * Rendered as a real ARIA tab list: arrow keys move between tabs, `Home` and
 * `End` jump to the ends, and only the selected tab is in the tab sequence so
 * a keyboard user reaches it in one press. The panel itself is rendered by the
 * sign-up page, which reads `active`.
 *
 * The tab state lives in the page (not here) because the page is what swaps
 * `IndividualSignupForm` for `OrganizationSignupForm`.
 */
export default function AuthTabs({ active, onChange }: AuthTabsProps) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);

  function move(direction: 1 | -1 | 'first' | 'last') {
    const index = TABS.findIndex((tab) => tab.id === active);
    const next =
      direction === 'first'
        ? 0
        : direction === 'last'
          ? TABS.length - 1
          : (index + direction + TABS.length) % TABS.length;

    onChange(TABS[next].id);
    buttons.current[next]?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    switch (event.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        event.preventDefault();
        move(1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        event.preventDefault();
        move(-1);
        break;
      case 'Home':
        event.preventDefault();
        move('first');
        break;
      case 'End':
        event.preventDefault();
        move('last');
        break;
      default:
        break;
    }
  }

  return (
    <div
      role="tablist"
      aria-label="Choose the account type you are registering"
      className="grid grid-cols-2 gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1"
    >
      {TABS.map((tab, index) => {
        const selected = tab.id === active;

        return (
          <button
            key={tab.id}
            ref={(element) => {
              buttons.current[index] = element;
            }}
            type="button"
            role="tab"
            id={`signup-tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`signup-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            onKeyDown={handleKeyDown}
            className={[
              'rounded-lg px-3 py-2 text-center text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-1',
              selected
                ? 'bg-white text-slate-900 shadow-sm shadow-slate-900/5'
                : 'text-slate-500 hover:text-slate-800',
            ].join(' ')}
          >
            <span className="block leading-tight">{tab.label}</span>
            <span
              className={[
                'mt-0.5 block text-[11px] font-normal leading-tight',
                selected ? 'text-slate-500' : 'text-slate-400',
              ].join(' ')}
            >
              {tab.hint}
            </span>
          </button>
        );
      })}
    </div>
  );
}
