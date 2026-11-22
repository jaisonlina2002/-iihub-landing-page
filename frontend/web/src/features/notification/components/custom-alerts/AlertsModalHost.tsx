'use client';

import { useCallback, useEffect, useState } from 'react';

import { OPEN_ALERTS_EVENT, alertsRequestFromSearch, type OpenAlertsOptions } from '@/features/notification/custom-alerts/modal';

import AlertsModal from './AlertsModal';

/**
 * Mounted once in the app shell. Opens the custom alerts window when anything asks for it
 * (openAlertsModal(), or an address such as /notifications?alerts=1), and takes the request out of
 * the address so that a refresh does not open it again.
 */
export default function AlertsModalHost() {
  const [request, setRequest] = useState<(OpenAlertsOptions & { key: number }) | null>(null);

  useEffect(() => {
    const fromAddress = alertsRequestFromSearch(window.location.search);
    if (fromAddress) {
      setRequest({ ...fromAddress, key: Date.now() });
      const url = new URL(window.location.href);
      url.searchParams.delete('alerts');
      url.searchParams.delete('alert');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }
    const onOpen = (event: Event) => setRequest({ ...((event as CustomEvent<OpenAlertsOptions>).detail ?? {}), key: Date.now() });
    window.addEventListener(OPEN_ALERTS_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_ALERTS_EVENT, onOpen);
  }, []);

  const close = useCallback(() => setRequest(null), []);

  return request ? <AlertsModal key={request.key} initialTab={request.tab} initialRuleId={request.ruleId} onClose={close} /> : null;
}
