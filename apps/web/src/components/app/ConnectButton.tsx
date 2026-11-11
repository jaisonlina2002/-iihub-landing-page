'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Clock3, Loader2, UserCheck, UserPlus, X } from 'lucide-react';

import { getErrorMessage } from '@/lib/api/client';
import {
  acceptConnection,
  declineConnection,
  fetchRelationshipStatus,
  sendConnectionRequest,
  withdrawConnection,
  type RelationshipStatus,
} from '@/lib/api/network';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]';
const SIZE = {
  sm: { box: 'min-h-[32px] px-3 text-[12px] gap-1', icon: 'h-3.5 w-3.5 shrink-0' },
  md: { box: 'min-h-[36px] px-4 text-[13px] gap-1.5', icon: 'h-4 w-4 shrink-0' },
} as const;
const BASE = `inline-flex cursor-pointer items-center justify-center rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const PRIMARY = `${BASE} bg-[#3525cd] text-white shadow-[0_1px_2px_rgba(53,37,205,0.25)] hover:bg-[#2b1ea8] active:bg-[#24198d]`;
const QUIET = `${BASE} border border-[#c3ceec] bg-white text-[#2b3a55] hover:border-[#9aa8d6] hover:bg-[#f4f7ff]`;
const STATUS = 'inline-flex items-center rounded-full font-semibold';

type Busy = null | 'connect' | 'withdraw' | 'accept' | 'decline';

/**
 * Connect, for one other person: Connect → Request sent (Withdraw) → Connected,
 * or Accept / Decline when they asked first. The server decides where you stand
 * (it also hides a block by them), so this draws that state, moves it after each
 * action, and reads it again if an action fails (the other side may have answered
 * meanwhile). Draws nothing for yourself or for someone you blocked.
 *
 * `name` (the person's name) labels the group for screen readers; `stretch` lets
 * the main action fill its row; `size="sm"` is the compact pill on a post card.
 */
export default function ConnectButton({
  userId,
  name,
  stretch = false,
  size = 'md',
}: {
  userId: string;
  name?: string;
  stretch?: boolean;
  /** `sm` is the compact pill on a feed post card. */
  size?: 'sm' | 'md';
}) {
  const ICON = SIZE[size].icon;
  const box = SIZE[size].box;
  const [status, setStatus] = useState<RelationshipStatus | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await fetchRelationshipStatus(userId));
    } catch {
      /* keep what is shown */
    }
  }, [userId]);

  useEffect(() => {
    let cancelled = false;
    fetchRelationshipStatus(userId)
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const run = useCallback(
    async (kind: Exclude<Busy, null>, action: () => Promise<RelationshipStatus>) => {
      setBusy(kind);
      setError(null);
      try {
        setStatus(await action());
      } catch (cause) {
        setError(getErrorMessage(cause));
        await refresh();
      } finally {
        setBusy(null);
      }
    },
    [refresh],
  );

  if (!status || status.state === 'self' || status.state === 'blocked') return null;

  const id = status.id;
  const grow = stretch ? 'flex-1' : '';
  const spinner = <Loader2 className={`${ICON} motion-safe:animate-spin`} aria-hidden="true" />;

  return (
    <div
      role="group"
      aria-label={name ? `Connection with ${name}` : 'Connection'}
      aria-busy={busy !== null}
      className={`flex flex-col gap-1.5 ${stretch ? 'w-full' : 'items-start'}`}
      data-testid="connect-button"
    >
      {status.state === 'incoming' ? (
        <p className="text-[12px] font-medium text-[#565e74]">{name ? `${name} wants to connect with you.` : 'Wants to connect with you.'}</p>
      ) : null}

      <div className={`flex flex-wrap items-center gap-2 ${stretch ? 'w-full' : ''}`}>
        {status.state === 'none' ? (
          <button
            type="button"
            disabled={busy !== null}
            className={`${PRIMARY} ${box} ${grow}`}
            onClick={() =>
              void run('connect', async () => {
                const sent = await sendConnectionRequest(userId);
                return { state: 'outgoing', id: sent.id };
              })
            }
          >
            {busy === 'connect' ? spinner : <UserPlus className={ICON} strokeWidth={2.2} aria-hidden="true" />}
            {busy === 'connect' ? 'Sending…' : 'Connect'}
          </button>
        ) : null}

        {status.state === 'outgoing' && id ? (
          <>
            <span className={`${STATUS} ${box} ${grow} justify-center bg-[#eef2ff] text-[#3525cd]`}>
              <Clock3 className={ICON} strokeWidth={2.2} aria-hidden="true" />
              Request sent
            </span>
            <button
              type="button"
              disabled={busy !== null}
              className={`${QUIET} ${box}`}
              onClick={() =>
                void run('withdraw', async () => {
                  await withdrawConnection(id);
                  return { state: 'none' };
                })
              }
            >
              {busy === 'withdraw' ? spinner : null}
              Withdraw
            </button>
          </>
        ) : null}

        {status.state === 'incoming' && id ? (
          <>
            <button
              type="button"
              disabled={busy !== null}
              className={`${PRIMARY} ${box} ${grow}`}
              onClick={() =>
                void run('accept', async () => {
                  await acceptConnection(id);
                  return { state: 'connected', id };
                })
              }
            >
              {busy === 'accept' ? spinner : <Check className={ICON} strokeWidth={2.4} aria-hidden="true" />}
              Accept
            </button>
            <button
              type="button"
              disabled={busy !== null}
              className={`${QUIET} ${box}`}
              onClick={() =>
                void run('decline', async () => {
                  await declineConnection(id);
                  return { state: 'none' };
                })
              }
            >
              {busy === 'decline' ? spinner : <X className={ICON} strokeWidth={2.2} aria-hidden="true" />}
              Decline
            </button>
          </>
        ) : null}

        {status.state === 'connected' ? (
          <span className={`${STATUS} ${box} ${grow} justify-center bg-[#e8f5e9] text-[#0d6b06]`}>
            <UserCheck className={ICON} strokeWidth={2.2} aria-hidden="true" />
            Connected
          </span>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-xs font-medium text-[#b00020]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
