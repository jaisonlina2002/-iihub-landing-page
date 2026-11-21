"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { API_BASE_URL } from "@/shared/api-client/client";
import { reportSessionActivity } from "@/features/identity/api/sessionActivity";
import { refreshSessionOnce } from "@/shared/api-client/sessionRefresh";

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
 *
 * M2-6-17: the person is warned five minutes before the hour is up, and every
 * open tab of theirs shares what they are doing - one tab's sign-out signs
 * out all of them, and activity in any tab keeps them all alive.
 */

/** Refresh when the last one is this old (the sign-in cookie lasts 30 minutes). */
export const REFRESH_AFTER_MS = 20 * 60 * 1000;
/** How often to look. */
const CHECK_EVERY_MS = 60 * 1000;
/** Someone counts as active for this long after their last interaction. */
export const ACTIVE_WITHIN_MS = 30 * 60 * 1000;
/** How often to tell the server the person did something (M2-6-16A). */
export const ACTIVITY_PING_MS = 5 * 60 * 1000;
/**
 * M2-6-17: the warning. The server ends a session after 60 minutes without
 * real activity (SESSION_IDLE_TIMEOUT_SECONDS), so the warning goes out five
 * minutes before that, with the time left to act on it.
 */
export const IDLE_WARNING_MS = 55 * 60 * 1000;
/** The server's own rule, kept here so the warning matches it exactly. */
export const IDLE_TIMEOUT_MS = 60 * 60 * 1000;
/** How often the warning is looked for. */
const IDLE_CHECK_EVERY_MS = 30 * 1000;

/** The channel every open tab of the same browser listens on. */
const SESSION_CHANNEL = "iihub-session";

/** What one tab tells the others. */
export type SessionMessage =
  | { type: "activity"; at: number }
  | { type: "signout" };

/** The idle session's state, for the warning the app shows. */
export interface IdleSession {
  /** True while the person has been idle long enough to be warned. */
  warning: boolean;
  /** "I am still here": tells the server, and starts the hour again. */
  staySignedIn: () => Promise<void>;
  /** Signs the person out of every open tab of this browser. */
  signOutEverywhere: () => void;
}

const ACTIVITY_EVENTS = ["pointerdown", "keydown", "touchstart", "scroll"] as const;

export function useSessionKeepAlive(onSignOut?: () => void): IdleSession {
  const [warning, setWarning] = useState(false);
  /** When the person was last seen doing something. Shared by every part of the hook. */
  const lastActive = useRef(Date.now());
  /** The channel the tabs of this browser talk over. */
  const channel = useRef<BroadcastChannel | null>(null);
  /** Kept in a ref so the channel's listener never closes over a stale one. */
  const signOutRef = useRef(onSignOut);
  signOutRef.current = onSignOut;

  const staySignedIn = useCallback(async () => {
    lastActive.current = Date.now();
    setWarning(false);
    await reportSessionActivity();
  }, []);

  const signOutEverywhere = useCallback(() => {
    channel.current?.postMessage({ type: "signout" } satisfies SessionMessage);
  }, []);

  useEffect(() => {
    let lastRefresh = Date.now();
    let lastPing = Date.now();
    let inFlight = false;

    const markActive = () => {
      lastActive.current = Date.now();
      setWarning(false);
      // Another tab of the same person is doing something: this one is not idle.
      channel.current?.postMessage({ type: "activity", at: lastActive.current } satisfies SessionMessage);
    };

    async function refreshIfDue() {
      const now = Date.now();
      if (inFlight || document.visibilityState === "hidden") return;
      if (now - lastRefresh < REFRESH_AFTER_MS || now - lastActive.current > ACTIVE_WITHIN_MS) return;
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
      if (now - lastActive.current > ACTIVE_WITHIN_MS) return; // they are not here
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

    // M2-6-17: the warning, five minutes before the session would end.
    const idleTimer = window.setInterval(() => {
      const idleFor = Date.now() - lastActive.current;
      setWarning(idleFor >= IDLE_WARNING_MS && idleFor < IDLE_TIMEOUT_MS);
    }, IDLE_CHECK_EVERY_MS);

    // M2-6-17: every open tab shares the activity and the sign-out.
    if (typeof BroadcastChannel !== "undefined") {
      const tabChannel = new BroadcastChannel(SESSION_CHANNEL);
      channel.current = tabChannel;
      tabChannel.onmessage = (event: MessageEvent<SessionMessage>) => {
        const message = event.data;
        if (!message || typeof message !== "object") return;
        if (message.type === "activity") {
          lastActive.current = Date.now();
          setWarning(false);
        } else if (message.type === "signout") {
          signOutRef.current?.();
        }
      };
    }

    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, markActive);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
      window.clearInterval(idleTimer);
      channel.current?.close();
      channel.current = null;
    };
  }, []);

  return { warning, staySignedIn, signOutEverywhere };
}
