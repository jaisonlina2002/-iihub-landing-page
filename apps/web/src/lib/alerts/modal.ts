/**
 * The custom alerts window (a card-style modal, not a page) can be opened from anywhere: the
 * settings, a notification, an email link. Whoever wants it open says so with this event, and the
 * one AlertsModalHost mounted in the app shell listens.
 */
export const OPEN_ALERTS_EVENT = 'i2hub:open-alerts';

export type AlertsTab = 'alerts' | 'matches';

export interface OpenAlertsOptions {
  /** Which part to show. Defaults to the person's alerts. */
  tab?: AlertsTab;
  /** For the matches part: only this alert's matches. */
  ruleId?: string;
}

export function openAlertsModal(options: OpenAlertsOptions = {}): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<OpenAlertsOptions>(OPEN_ALERTS_EVENT, { detail: options }));
}

/**
 * An address like /notifications?alerts=1 (the link in the digest email) or ?alerts=1&alert=<id>
 * opens the window. Returns what to open, or null when the address asks for nothing.
 */
export function alertsRequestFromSearch(search: string): OpenAlertsOptions | null {
  const params = new URLSearchParams(search);
  if (!params.has('alerts')) return null;
  const ruleId = params.get('alert') ?? undefined;
  return { tab: 'matches', ...(ruleId ? { ruleId } : {}) };
}
