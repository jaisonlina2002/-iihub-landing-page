"use client";

import { useEffect } from "react";

import { API_BASE_URL } from "@/lib/api/client";
import { refreshSessionOnce } from "@/lib/api/sessionRefresh";

/**
 * The sign-in cookie lasts 30 minutes and the refresh cookie the whole
 * session. While someone is actually using a signed-in screen, this asks for a
 * fresh pair before the short one runs out, so they are not signed out every
 * half hour. It only refreshes after recent activity (a click, a key, a touch
 * or a scroll in the last half hour): a tab left open and untouched is not
 * kept alive, so the server's one-hour idle limit still applies.
 */

/** Refresh when the last one is this old (the sign-in cookie lasts 30 minutes). */
export const REFRESH_AFTER_MS = 20 * 60 * 1000;
/** How often to look. */
const CHECK_EVERY_MS = 60 * 1000;
/** Someone counts as active for this long after their last interaction. */
export const ACTIVE_WITHIN_MS = 30 * 60 * 1000;

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "scroll"] as const;

export function useSessionKeepAlive(): void {
  useEffect(() => {
    let lastActive = Date.now();
    let lastRefresh = Date.now();
    let inFlight = false;

    const markActive = () => {
      lastActive = Date.now();
    };

    async function refreshIfDue() {
      const now = Date.now();
      if (inFlight || document.visibilityState === "hidden") return;
      if (now - lastRefresh < REFRESH_AFTER_MS || now - lastActive > ACTIVE_WITHIN_MS) return;
      inFlight = true;
      try {
        // Shares the one refresh with the 401 retry and with other tabs, so two
        // refreshes never overlap (the server ends the session on a reused token).
        const ok = await refreshSessionOnce(async () => {
          const response = await fetch(`${API_BASE_URL}/api/auth/refresh`, {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          });
          return response.ok;
        });
        // A failed refresh means the session really is over; the next request
        // answers 401 and the screen shows its sign-in prompt as it always did.
        if (ok) lastRefresh = Date.now();
      } catch {
        // Offline for a moment: try again at the next check.
      } finally {
        inFlight = false;
      }
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") void refreshIfDue();
    };

    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, markActive, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => void refreshIfDue(), CHECK_EVERY_MS);

    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, markActive);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);
}
