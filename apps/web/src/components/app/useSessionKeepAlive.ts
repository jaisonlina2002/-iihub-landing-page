"use client";

import { useEffect } from "react";

import { API_BASE_URL } from "@/lib/api/client";
import { reportSessionActivity } from "@/lib/api/sessionActivity";
import { refreshSessionOnce } from "@/lib/api/sessionRefresh";

/**
 * The sign-in cookie lasts 30 minutes and the refresh cookie the whole
 * session. While someone is actually using a signed-in screen, this asks for a
 * fresh pair before the short one runs out, so they are not signed out every
 * half hour. It only refreshes after recent activity (a click, a key, a touch
 * or a scroll in the last half hour): a tab left open and untouched is not
 * kept alive, so the server's one-hour idle limit still applies.
 *
 * M2-6-16A: the server measures the idle window against REAL user action, so
 * the browser now tells it. A refresh is a background request and never counts,
 * so without this call an active person would still be signed out after an
 * hour of reading. The ping is throttled to one every five minutes, which is
 * what the task asks for.
 */

/** Refresh when the last one is this old (the sign-in cookie lasts 30 minutes). */
export const REFRESH_AFTER_MS = 20 * 60 * 1000;
/** How often to look. */
const CHECK_EVERY_MS = 60 * 1000;
/** Someone counts as active for this long after their last interaction. */
export const ACTIVE_WITHIN_MS = 30 * 60 * 1000;
/** How often to tell the server the person did something (M2-6-16A). */
export const ACTIVITY_PING_MS = 5 * 60 * 1000;

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "scroll"] as const;

export function useSessionKeepAlive(): void {
  useEffect(() => {
    let lastActive = Date.now();
    let lastRefresh = Date.now();
    let lastPing = Date.now();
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

    /**
     * Tells the server the person did something, so the session's idle window
     * measures real activity (M2-6-16A). At most one call every five minutes:
     * the server counts an action at most once a minute anyway, and the ping
     * must not be a request per keystroke.
     */
    async function pingActivityIfDue() {
      const now = Date.now();
      if (now - lastActive > ACTIVE_WITHIN_MS) return; // they are not here
      if (now - lastPing < ACTIVITY_PING_MS) return;
      lastPing = now;
      try {
        await reportSessionActivity();
      } catch {
        // The ping is a hint; if it fails the next request still counts as
        // activity, so there is nothing to recover here.
      }
    }

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshIfDue();
        // A tab that becomes visible is itself a user action.
        markActive();
        void pingActivityIfDue();
      }
    };

    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, markActive, { passive: true });
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      void refreshIfDue();
      void pingActivityIfDue();
    }, CHECK_EVERY_MS);

    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, markActive);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);
}
