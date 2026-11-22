'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

import CustomAlertsCard from '@/features/notification/components/CustomAlertsCard';
import type { AlertsTab } from '@/features/notification/custom-alerts/modal';

import AlertMatches from './AlertMatches';

const TABS: ReadonlyArray<readonly [AlertsTab, string]> = [
  ['alerts', 'My alerts'],
  ['matches', 'Matches'],
];

/**
 * Custom alerts, in a card-style window over the page (a full-screen sheet on a phone), not a page of
 * their own. "My alerts" creates, edits, pauses and deletes alerts; "Matches" lists every post that
 * matched, for all alerts or one. Escape, the close button and a click outside all close it.
 */
export default function AlertsModal({ initialTab = 'alerts', initialRuleId = '', onClose }: { initialTab?: AlertsTab; initialRuleId?: string; onClose: () => void }) {
  const [tab, setTab] = useState<AlertsTab>(initialTab);
  const [ruleId, setRuleId] = useState(initialRuleId);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-900/60 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="Custom alerts"
        tabIndex={-1}
        className="flex h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-white shadow-2xl outline-none sm:h-auto sm:max-h-[90dvh] sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 pb-3 pt-4">
          <div className="min-w-0">
            <h2 className="font-heading text-lg font-extrabold text-[#0F172A]">Custom alerts</h2>
            <p className="text-xs text-slate-500">Say what you want to hear about. Every match is kept here for 60 days.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close custom alerts"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div role="tablist" aria-label="Custom alerts" className="flex gap-1 border-b border-slate-100 px-5">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`alerts-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`alerts-panel-${id}`}
              onClick={() => setTab(id)}
              className={`relative min-h-[44px] cursor-pointer px-3 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${tab === id ? 'text-primary' : 'text-slate-500 hover:text-primary'}`}
            >
              {label}
              {tab === id ? <span aria-hidden="true" className="pointer-events-none absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-primary" /> : null}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`alerts-panel-${tab}`} aria-labelledby={`alerts-tab-${tab}`} className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {tab === 'alerts' ? (
            <CustomAlertsCard
              onViewMatches={(id) => {
                setRuleId(id ?? '');
                setTab('matches');
              }}
            />
          ) : (
            <AlertMatches ruleId={ruleId} onRuleChange={setRuleId} onNavigate={onClose} />
          )}
        </div>
      </div>
    </div>
  );
}
