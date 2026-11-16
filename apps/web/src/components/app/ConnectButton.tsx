'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Clock3, Loader2, Undo2, UserCheck, UserPlus, X } from 'lucide-react';

import MoreMenu from './MoreMenu';
import { useViewerIsOrg } from './viewerKind';

import { getErrorMessage } from '@/lib/api/client';
import {
  acceptConnection,
  declineConnection,
  fetchRelationshipStatus,
  sendConnectionRequest,
  withdrawConnection,
  WITHDRAW_COOLDOWN_DAYS,
  type RelationshipStatus,
} from '@/lib/api/network';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const SIZE = {
  sm: { box: 'min-h-[32px] px-3 text-[12px] gap-1', icon: 'h-3.5 w-3.5 shrink-0' },
  md: { box: 'min-h-[36px] px-4 text-[13px] gap-1.5', icon: 'h-4 w-4 shrink-0' },
} as const;
const BASE = `inline-flex cursor-pointer items-center justify-center rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const PRIMARY = `${BASE} bg-primary text-white hover:bg-primary-hover active:bg-primary-hover`;
const OUTLINE = `${BASE} border border-primary bg-white text-primary hover:bg-primary-soft`;
const QUIET = `${BASE} border border-line-strong bg-white text-ink hover:border-primary/40 hover:bg-surface-muted`;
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
type ConnectButtonProps = {
  userId: string;
  name?: string;
  stretch?: boolean;
  /** `sm` is the compact pill on a feed post card. */
  size?: 'sm' | 'md';
};

/** Organisations and institutions do not connect with people: no button for them. */
export default function ConnectButton(props: ConnectButtonProps) {
  const viewerIsOrg = useViewerIsOrg();
  return viewerIsOrg ? null : <PersonConnectButton {...props} />;
}

function PersonConnectButton({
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
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);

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
      className={`motion-fade flex flex-col gap-1.5 ${stretch ? 'w-full' : 'items-start'}`}
      data-testid="connect-button"
    >
      <div className={`flex flex-wrap items-center gap-2 ${stretch ? 'w-full' : ''}`}>
        {status.state === 'none' && status.retryAfter ? (
          // Held back after a withdrawal (or a decline): say until when, instead of failing on the click.
          <span className={`motion-state ${STATUS} ${box} ${grow} justify-center text-muted`}>
            <Clock3 className={ICON} strokeWidth={2.2} aria-hidden="true" />
            Connect from {new Date(status.retryAfter).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
          </span>
        ) : null}

        {status.state === 'none' && !status.retryAfter ? (
          <button
            type="button"
            disabled={busy !== null}
            className={`${OUTLINE} ${box} ${grow}`}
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

        {status.state === 'outgoing' && id && !confirmWithdraw ? (
          <>
            <span className={`motion-state ${STATUS} ${box} ${grow} justify-center bg-pending-soft text-pending`}>
              <Clock3 className={ICON} strokeWidth={2.2} aria-hidden="true" />
              Request sent
            </span>
            {/* Withdraw is the rarer choice: one step away, in the More menu. */}
            <MoreMenu
              size={size}
              label={name ? `More options for your request to ${name}` : 'More options for your request'}
              items={[
                {
                  label: 'Withdraw request',
                  icon: <Undo2 className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />,
                  onSelect: () => setConfirmWithdraw(true),
                },
              ]}
            />
          </>
        ) : null}

        {status.state === 'outgoing' && id && confirmWithdraw ? (
          // The warning before a withdrawal: it cannot be taken back.
          <div role="alertdialog" aria-label="Withdraw request" className="motion-reveal flex w-full max-w-xs flex-col gap-2 rounded-lg border border-line bg-surface-muted p-3">
            <p className="text-[12px] leading-5 text-ink">
                Withdraw request? You can&apos;t invite {name ?? 'them'} again for {WITHDRAW_COOLDOWN_DAYS} days.
              </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                autoFocus
                disabled={busy !== null}
                className={`${BASE} ${SIZE.sm.box} bg-danger text-white hover:bg-danger/90`}
                onClick={() =>
                  void run('withdraw', async () => {
                    await withdrawConnection(id);
                    setConfirmWithdraw(false);
                    return { state: 'none', retryAfter: new Date(Date.now() + WITHDRAW_COOLDOWN_DAYS * 86_400_000).toISOString() };
                  })
                }
              >
                {busy === 'withdraw' ? spinner : null}
                Withdraw
              </button>
              <button
                type="button"
                disabled={busy !== null}
                className={`${QUIET} ${SIZE.sm.box}`}
                onClick={() => setConfirmWithdraw(false)}
              >
                Keep request
              </button>
            </div>
          </div>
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
          <span className={`motion-state ${STATUS} ${box} ${grow} justify-center bg-success-soft text-success`}>
            <UserCheck className={ICON} strokeWidth={2.2} aria-hidden="true" />
            Connected
          </span>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
