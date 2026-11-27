'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, Clock3, Loader2, Undo2, UserCheck, UserMinus, UserPlus, X } from 'lucide-react';

import MoreMenu, { type MoreMenuItem } from '../../../shared/ui/MoreMenu';
import { useViewerIsOrg } from '../../../shared/session/viewerKind';

import { getErrorMessage, isApiError } from '@/shared/api-client/client';
import {
  acceptConnection,
  declineConnection,
  fetchHowMetContext,
  fetchRelationshipStatus,
  removeConnection,
  sendConnectionRequest,
  withdrawConnection,
  WITHDRAW_COOLDOWN_DAYS,
  type HowMetAnswer,
  type HowMetContext,
  type RelationshipStatus,
} from '@/features/relationship/api/network';

import HowMetCard from './HowMetCard';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const SIZE = {
  sm: { box: 'min-h-[44px] px-3 text-[12px] gap-1 sm:min-h-[32px]', icon: 'h-3.5 w-3.5 shrink-0' },
  md: { box: 'min-h-[36px] px-4 text-[13px] gap-1.5', icon: 'h-4 w-4 shrink-0' },
} as const;
const BASE = `inline-flex cursor-pointer items-center justify-center rounded-full font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const PRIMARY = `${BASE} bg-primary text-white hover:bg-primary-hover active:bg-primary-hover`;
const OUTLINE = `${BASE} border border-primary bg-white text-primary hover:bg-primary-soft`;
const QUIET = `${BASE} border border-line-strong bg-white text-ink hover:border-primary/40 hover:bg-surface-muted`;
const STATUS = 'inline-flex items-center rounded-full font-semibold';

type Busy = null | 'connect' | 'withdraw' | 'accept' | 'decline' | 'remove';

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
  /**
   * More choices for this person (Block, on a profile). They join the request or
   * connection menu, so the row never shows two "⋯" buttons.
   */
  menuItems?: MoreMenuItem[];
  /**
   * On a feed card: tapping "Connected" opens the remove confirmation directly,
   * so no second three-dot menu is added beside the post's own menu.
   */
  removeOnClick?: boolean;
  /** Extra action drawn to the LEFT of the connection control while connected. */
  connectedAction?: ReactNode;
};

/** Organisations and institutions do not connect with people: no button for them. */
export default function ConnectButton(props: ConnectButtonProps) {
  const viewerIsOrg = useViewerIsOrg();
  if (!viewerIsOrg) return <PersonConnectButton {...props} />;
  return props.menuItems?.length ? <MoreMenu size={props.size} label={menuLabel(props.name)} items={props.menuItems} /> : null;
}

function menuLabel(name?: string) {
  return name ? `More actions for ${name}` : 'More actions';
}

/**
 * True when a refused request answers 409 and the state read afterwards
 * explains it: a request from either side, a connection, or a cooldown after
 * a withdrawal or decline. The button itself then shows that state, so a red
 * line beside it would only repeat it. A 409 that leaves the person on a bare
 * "Connect" (nothing on screen explains it) is still worth a sentence.
 */
function isConflictExplainedBy(cause: unknown, status: RelationshipStatus | null): boolean {
  if (!isApiError(cause) || cause.status !== 409) return false;
  return status !== null && (status.state !== 'none' || Boolean(status.retryAfter));
}

function PersonConnectButton({
  userId,
  name,
  stretch = false,
  size = 'md',
  menuItems = [],
  removeOnClick = false,
  connectedAction,
}: ConnectButtonProps) {
  const ICON = SIZE[size].icon;
  const box = SIZE[size].box;
  const [status, setStatus] = useState<RelationshipStatus | null>(null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [howMet, setHowMet] = useState<HowMetContext | null>(null);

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

  /** Sends the request, with the answer to "How do you know them?" when given. */
  const sendRequest = async (answer?: HowMetAnswer) => {
    setBusy('connect');
    setError(null);
    try {
      const sent = await sendConnectionRequest(userId, answer);
      setHowMet(null);
      setStatus({ state: 'outgoing', id: sent.id });
    } catch (cause) {
      // A 409 means the relationship already exists - a request from either
      // side, a live connection, or a cooldown after a withdrawal or decline.
      // Read the state again and let the button say it; a red line beside
      // "Request sent" (or "Connect from ...") would only repeat it. Never a
      // raw status line: getErrorMessage() drops anything technical.
      const settled = await fetchRelationshipStatus(userId).catch(() => null);
      if (settled) setStatus(settled);
      if (isConflictExplainedBy(cause, settled)) {
        setHowMet(null);
      } else {
        // Keep the card open so the person can change the answer or try again.
        setError(getErrorMessage(cause));
      }
    } finally {
      setBusy(null);
    }
  };

  /** Connect: ask "How do you know them?" first, unless there is no step for this pair (yourself). */
  const startConnect = async () => {
    setBusy('connect');
    setError(null);
    try {
      const context = await fetchHowMetContext(userId);
      if (context.mode === 'none') {
        setBusy(null);
        await sendRequest();
        return;
      }
      setHowMet(context);
    } catch {
      // The step is a nicety: if it cannot load, send the request as before.
      setBusy(null);
      await sendRequest();
      return;
    }
    setBusy(null);
  };

  const extraMenu = menuItems.length ? <MoreMenu size={size} label={menuLabel(name)} items={menuItems} /> : null;

  if (!status || status.state === 'self' || status.state === 'blocked') return extraMenu;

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
            onClick={() => void startConnect()}
          >
            {busy === 'connect' ? spinner : <UserPlus className={ICON} strokeWidth={2.2} aria-hidden="true" />}
            {busy === 'connect' ? 'Sending…' : 'Connect'}
          </button>
        ) : null}

        {status.state === 'none' && !howMet ? extraMenu : null}

        {status.state === 'none' && howMet ? (
          <HowMetCard
            name={name ?? 'them'}
            context={howMet}
            busy={busy === 'connect'}
            error={error}
            onCancel={() => {
              setHowMet(null);
              setError(null);
            }}
            onSend={(answer) => void sendRequest(answer)}
          />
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
                ...menuItems,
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
            {extraMenu}
          </>
        ) : null}

        {status.state === 'connected' && !confirmRemove ? connectedAction : null}

        {status.state === 'connected' && !confirmRemove && removeOnClick ? (
          // A feed card has its own "..." menu for Edit/Delete, so the
          // connection is removed by tapping this control itself.
          <button
            type="button"
            aria-pressed="true"
            disabled={busy !== null}
            className={`motion-state ${STATUS} ${box} ${grow} cursor-pointer justify-center bg-success-soft text-success`}
            onClick={() => setConfirmRemove(true)}
          >
            <UserCheck className={ICON} strokeWidth={2.2} aria-hidden="true" />
            Connected
          </button>
        ) : null}

        {status.state === 'connected' && !confirmRemove && !removeOnClick ? (
          <>
            <span className={`motion-state ${STATUS} ${box} ${grow} justify-center bg-success-soft text-success`}>
              <UserCheck className={ICON} strokeWidth={2.2} aria-hidden="true" />
              Connected
            </span>
            <MoreMenu
              size={size}
              label={name ? `More options for your connection with ${name}` : 'More options for this connection'}
              items={[
                {
                  label: 'Remove connection',
                  icon: <UserMinus className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />,
                  onSelect: () => setConfirmRemove(true),
                },
                ...menuItems,
              ]}
            />
          </>
        ) : null}

        {status.state === 'connected' && confirmRemove ? (
          <div role="alertdialog" aria-label="Remove connection" className="motion-reveal flex w-full max-w-xs flex-col gap-2 rounded-lg border border-line bg-surface-muted p-3">
            <p className="text-[12px] leading-5 text-ink">
              Remove {name ?? 'this person'} from your connections? They won&apos;t be told.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                autoFocus
                disabled={busy !== null}
                className={`${BASE} ${SIZE.sm.box} bg-danger text-white hover:bg-danger/90`}
                onClick={() =>
                  void run('remove', async () => {
                    await removeConnection(userId);
                    setConfirmRemove(false);
                    return { state: 'none' };
                  })
                }
              >
                {busy === 'remove' ? spinner : null}
                Remove
              </button>
              <button type="button" disabled={busy !== null} className={`${QUIET} ${SIZE.sm.box}`} onClick={() => setConfirmRemove(false)}>
                Keep
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {error && !howMet ? (
        <p role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
