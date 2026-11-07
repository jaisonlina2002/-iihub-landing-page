'use client';

import { useCallback, useEffect, useState } from 'react';

import { getErrorMessage } from '@/lib/api/client';
import {
  acceptConnection,
  declineConnection,
  fetchRelationshipStatus,
  sendConnectionRequest,
  withdrawConnection,
  type RelationshipStatus,
} from '@/lib/api/network';

const BASE =
  'inline-flex min-h-[36px] cursor-pointer items-center justify-center rounded-full px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-60';
const PRIMARY = `${BASE} bg-[#3525cd] text-white hover:bg-[#2b1ea8]`;
const QUIET = `${BASE} border border-[#c3ceec] bg-white text-[#2b3a55] hover:bg-[#f4f7ff]`;

/**
 * Connect / Request sent / Accept + Decline / Connected, for one other person.
 * The server decides where you stand (it also hides a block by them), so this
 * only draws the state and moves it after each action. Draws nothing for
 * yourself or for a person you blocked.
 */
export default function ConnectButton({ userId }: { userId: string }) {
  const [status, setStatus] = useState<RelationshipStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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

  const run = useCallback(async (action: () => Promise<RelationshipStatus>) => {
    setBusy(true);
    setError(null);
    try {
      setStatus(await action());
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }, []);

  if (!status || status.state === 'self' || status.state === 'blocked') return null;

  const id = status.id;
  return (
    <div className="flex flex-col items-start gap-1.5" data-testid="connect-button">
      <div className="flex flex-wrap items-center gap-2">
        {status.state === 'none' ? (
          <button
            type="button"
            disabled={busy}
            className={PRIMARY}
            onClick={() =>
              void run(async () => {
                const sent = await sendConnectionRequest(userId);
                return { state: 'outgoing', id: sent.id };
              })
            }
          >
            Connect
          </button>
        ) : null}
        {status.state === 'outgoing' && id ? (
          <>
            <span className={`${BASE} cursor-default border border-[#c3ceec] bg-[#eef2ff] text-[#3525cd]`}>Request sent</span>
            <button
              type="button"
              disabled={busy}
              className={QUIET}
              onClick={() =>
                void run(async () => {
                  await withdrawConnection(id);
                  return { state: 'none' };
                })
              }
            >
              Withdraw
            </button>
          </>
        ) : null}
        {status.state === 'incoming' && id ? (
          <>
            <button
              type="button"
              disabled={busy}
              className={PRIMARY}
              onClick={() =>
                void run(async () => {
                  await acceptConnection(id);
                  return { state: 'connected', id };
                })
              }
            >
              Accept
            </button>
            <button
              type="button"
              disabled={busy}
              className={QUIET}
              onClick={() =>
                void run(async () => {
                  await declineConnection(id);
                  return { state: 'none' };
                })
              }
            >
              Decline
            </button>
          </>
        ) : null}
        {status.state === 'connected' ? (
          <span className={`${BASE} cursor-default border border-[#A7F3D0] bg-[#ECFDF5] text-[#0b6b5e]`}>Connected</span>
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
