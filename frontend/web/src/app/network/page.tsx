'use client';

import Link from 'next/link';
import VerifiedTick from '@/shared/ui/VerifiedTick';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  Ban,
  Building2,
  Clock3,
  Inbox,
  Loader2,
  UserMinus,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react';

import AppShell from '@/shared/layout/AppShell';
import HowMetCard, { HowMetLine } from '@/features/relationship/components/HowMetCard';
import MoreMenu from '@/shared/ui/MoreMenu';
import { getErrorMessage } from '@/shared/api-client/client';
import {
  acceptConnection,
  blockPerson,
  declineConnection,
  fetchBlocked,
  fetchConnections,
  fetchFollowing,
  fetchPending,
  fetchHowMetContext,
  fetchSuggestions,
  removeConnection,
  sendConnectionRequest,
  unblockPerson,
  unfollowOrg,
  withdrawConnection,
  WITHDRAW_COOLDOWN_DAYS,
  type HowMetAnswer,
  type HowMetContext,
  type NetworkPage,
  type NetworkPerson,
  type Suggestion,
  type SuggestionReason,
  type Suggestions,
} from '@/features/relationship/api/network';
import { initialsOf } from '@/shared/utils/text';
import { ListSkeleton } from '@/shared/layout/PageSkeletons';

/**
 * My network (LinkedIn-style): a "Manage my network" menu on the left (a row of
 * chips on a phone) and the chosen list on the right. Invitations put Accept
 * first; Withdraw and Block are never the main button: Withdraw asks first and
 * says how long the wait is, Block lives in each person's More menu and asks first.
 */

type Tab = 'connections' | 'requests' | 'suggestions' | 'following' | 'blocked';

const TABS: ReadonlyArray<readonly [Tab, string, LucideIcon]> = [
  ['connections', 'Connections', Users],
  ['requests', 'Requests', Inbox],
  ['suggestions', 'People you may know', UserPlus],
  ['following', 'Following', Building2],
  ['blocked', 'Blocked', Ban],
];

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
const BUTTON = `inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const PRIMARY = `${BUTTON} bg-primary text-white hover:bg-primary-hover`;
const OUTLINE = `${BUTTON} border border-primary bg-white text-primary hover:bg-primary-soft`;
const QUIET = `${BUTTON} border border-line-strong bg-white text-ink hover:border-primary/40 hover:bg-surface-muted`;
const DANGER = `${BUTTON} bg-danger text-white hover:bg-danger/90`;
const CARD = 'rounded-xl border border-line bg-white';

function Avatar({ name, url, size = 48, square = false }: { name: string; url: string | null; size?: number; square?: boolean }) {
  const shape = square ? 'rounded-xl' : 'rounded-full';
  const style = { width: size, height: size };
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img loading="lazy" decoding="async" src={url} alt="" style={style} className={`shrink-0 object-cover ${shape}`} />
  ) : (
    <span
      aria-hidden="true"
      style={style}
      className={`flex shrink-0 items-center justify-center bg-primary-soft text-sm font-semibold text-primary ${shape}`}
    >
      {initialsOf(name)}
    </span>
  );
}

function Row({
  name,
  avatarUrl,
  sub,
  meta,
  actions,
  href,
  square,
  below,
  detail,
  verified,
}: {
  href?: string;
  name: string;
  /** The person's verified work-email tick. */
  verified?: boolean;
  avatarUrl: string | null;
  sub: string | null;
  /** A quiet third line (when, why). */
  meta?: ReactNode;
  actions?: ReactNode;
  square?: boolean;
  /** Shown under the row (a confirmation). */
  below?: ReactNode;
  /** Under the text, beside the avatar (how they know you). */
  detail?: ReactNode;
}) {
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={name} url={avatarUrl} square={square} />
        <div className="min-w-0 flex-1">
          <span className="inline-flex max-w-full items-center gap-1">
            {href ? (
              <Link href={href} className={`break-words text-sm font-semibold text-ink hover:underline ${FOCUS}`}>
                {name}
              </Link>
            ) : (
              <span className="break-words text-sm font-bold text-ink">{name}</span>
            )}
            {verified ? <VerifiedTick /> : null}
          </span>
          {sub ? <p className="break-words text-[13px] text-muted">{sub}</p> : null}
          {meta ? <p className="mt-0.5 text-xs text-muted">{meta}</p> : null}
          {detail}
        </div>
        {/* Named after the person, so a screen reader says whose Accept or Block this is. */}
        {actions ? (
          <div role="group" aria-label={name} className="flex items-center gap-2">
            {actions}
          </div>
        ) : null}
      </div>
      {below}
    </li>
  );
}

/** A warning that must be answered before something that cannot be taken back. */
function Confirm({
  label,
  text,
  confirm,
  cancel,
  busy,
  onConfirm,
  onCancel,
}: {
  label: string;
  text: ReactNode;
  confirm: string;
  cancel: string;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div role="alertdialog" aria-label={label} className="motion-reveal mt-3 rounded-lg border border-line bg-surface-muted p-3 sm:ml-[60px]">
      <p className="text-[13px] leading-5 text-ink">{text}</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" autoFocus disabled={busy} className={DANGER} onClick={onConfirm}>
          {busy ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" /> : null}
          {confirm}
        </button>
        <button type="button" disabled={busy} className={QUIET} onClick={onCancel}>
          {cancel}
        </button>
      </div>
    </div>
  );
}

const personSub = (p: NetworkPerson) => [`@${p.username}`, p.location].filter(Boolean).join(' · ');
const profileHref = (p: NetworkPerson) => `/profile/${encodeURIComponent(p.username)}`;
const firstName = (p: NetworkPerson) => p.fullName.split(' ')[0] || p.fullName;
const since = (iso: string) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

interface Paged<T> {
  items: T[];
  next: string | null;
  loading: boolean;
  error: string | null;
  more: () => Promise<void>;
  remove: (id: string) => void;
}

/** A cursor-paged list that remembers what it has loaded. */
function usePagedList<T extends { id: string }>(load: (cursor?: string | null) => Promise<NetworkPage<T>>): Paged<T> {
  const [items, setItems] = useState<T[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((page) => {
        if (cancelled) return;
        setItems(page.items);
        setNext(page.nextCursor);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(getErrorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [load]);

  const more = useCallback(async () => {
    if (!next) return;
    try {
      const page = await load(next);
      setItems((current) => [...current, ...page.items]);
      setNext(page.nextCursor);
    } catch (cause) {
      setError(getErrorMessage(cause));
    }
  }, [load, next]);

  const remove = (id: string) => setItems((current) => current.filter((item) => item.id !== id));
  return { items, next, loading, error, more, remove };
}

function Empty({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <Icon className="h-6 w-6 text-muted/60" strokeWidth={1.6} aria-hidden="true" />
      <p className="mt-2.5 text-sm font-semibold text-ink">{title}</p>
      {children ? <p className="mt-1 max-w-sm text-[13px] text-muted">{children}</p> : null}
    </div>
  );
}

function List<T extends { id: string }>({
  state,
  empty,
  label = 'Loading…',
  children,
}: {
  state: Paged<T>;
  empty: ReactNode;
  /** What the loading placeholder says to a screen reader. */
  label?: string;
  children: ReactNode;
}) {
  if (state.loading) return <ListSkeleton label={label} action />;
  if (state.error) {
    return (
      <p role="alert" className="px-5 py-8 text-center text-sm text-danger">
        {state.error}
      </p>
    );
  }
  if (state.items.length === 0) return <>{empty}</>;
  return (
    <>
      <ul className="divide-y divide-line-soft">{children}</ul>
      {state.next ? (
        <div className="flex justify-center border-t border-line-soft px-5 py-4">
          <button type="button" onClick={() => void state.more()} className={QUIET}>
            Load more
          </button>
        </div>
      ) : null}
    </>
  );
}

function Alert({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="mx-4 mt-3 text-sm text-danger sm:mx-5">
      {error}
    </p>
  ) : null;
}

const loadConnections = (cursor?: string | null) => fetchConnections(cursor);
const loadIncoming = (cursor?: string | null) => fetchPending('incoming', cursor);
const loadOutgoing = (cursor?: string | null) => fetchPending('outgoing', cursor);
const loadFollowing = (cursor?: string | null) => fetchFollowing(cursor);
const loadBlocked = (cursor?: string | null) => fetchBlocked(cursor);

function ConnectionsTab() {
  const state = usePagedList(loadConnections);
  const [confirming, setConfirming] = useState<{ id: string; kind: 'remove' | 'block' } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const act = (connectionId: string, userId: string, kind: 'remove' | 'block') => {
    setError(null);
    setBusy(true);
    (kind === 'block' ? blockPerson(userId) : removeConnection(userId))
      .then(() => {
        setConfirming(null);
        state.remove(connectionId);
      })
      .catch((cause: unknown) => setError(getErrorMessage(cause)))
      .finally(() => setBusy(false));
  };

  return (
    <>
      <Alert error={error} />
      <List
        state={state}
        label="Loading your connections…"
        empty={
          <Empty icon={Users} title="No connections yet" />
        }
      >
        {state.items.map((c) => (
          <Row
            key={c.id}
            name={c.user.fullName}
            verified={c.user.verified}
            href={profileHref(c.user)}
            avatarUrl={c.user.avatarUrl}
            sub={personSub(c.user)}
            meta={since(c.since) ? `Connected ${since(c.since)}` : null}
            actions={
              <>
                <Link href={profileHref(c.user)} className={`${QUIET} hidden sm:inline-flex`}>
                  View profile
                </Link>
                <MoreMenu
                  label={`More actions for ${c.user.fullName}`}
                  items={[
                    {
                      label: 'Remove connection',
                      icon: <UserMinus className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />,
                      onSelect: () => setConfirming({ id: c.id, kind: 'remove' }),
                    },
                    {
                      label: 'Block',
                      danger: true,
                      icon: <Ban className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />,
                      onSelect: () => setConfirming({ id: c.id, kind: 'block' }),
                    },
                  ]}
                />
              </>
            }
            below={
              confirming?.id === c.id ? (
                confirming.kind === 'block' ? (
                  <Confirm
                    label={`Block ${c.user.fullName}`}
                    text={`Block ${firstName(c.user)}? They won't be able to see your profile or contact you.`}
                    confirm="Confirm block"
                    cancel="Cancel"
                    busy={busy}
                    onConfirm={() => act(c.id, c.user.id, 'block')}
                    onCancel={() => setConfirming(null)}
                  />
                ) : (
                  <Confirm
                    label={`Remove ${c.user.fullName}`}
                    text={`Remove ${firstName(c.user)} from your connections? They won't be told.`}
                    confirm="Remove"
                    cancel="Cancel"
                    busy={busy}
                    onConfirm={() => act(c.id, c.user.id, 'remove')}
                    onCancel={() => setConfirming(null)}
                  />
                )
              ) : null
            }
          />
        ))}
      </List>
    </>
  );
}

function RequestsTab() {
  const incoming = usePagedList(loadIncoming);
  const outgoing = usePagedList(loadOutgoing);
  const [busy, setBusy] = useState<string | null>(null);
  const [withdrawing, setWithdrawing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const act = async (id: string, action: () => Promise<unknown>, done: () => void) => {
    setBusy(id);
    setError(null);
    try {
      await action();
      done();
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <Alert error={error} />
      <h3 className="px-4 pt-4 text-[13px] font-semibold text-ink sm:px-5">Received</h3>
      <List
        state={incoming}
        label="Loading requests you received…"
        empty={<p className="px-4 py-5 text-sm text-muted sm:px-5">No pending invitations</p>}
      >
        {incoming.items.map((r) => (
          <Row
            key={r.id}
            name={r.user.fullName}
            verified={r.user.verified}
            href={profileHref(r.user)}
            avatarUrl={r.user.avatarUrl}
            sub={personSub(r.user)}
            meta={since(r.requestedAt) || null}
            detail={r.howMet ? <HowMetLine howMet={r.howMet} /> : null}
            actions={
              <>
                <button
                  type="button"
                  disabled={busy === r.id}
                  className={QUIET}
                  onClick={() => void act(r.id, () => declineConnection(r.id), () => incoming.remove(r.id))}
                >
                  Decline
                </button>
                <button
                  type="button"
                  disabled={busy === r.id}
                  className={PRIMARY}
                  onClick={() => void act(r.id, () => acceptConnection(r.id), () => incoming.remove(r.id))}
                >
                  Accept
                </button>
              </>
            }
          />
        ))}
      </List>

      <h3 className="mt-2 border-t border-line-soft px-4 pt-4 text-[13px] font-semibold text-ink sm:px-5">Sent</h3>
      <List
        state={outgoing}
        label="Loading requests you sent…"
        empty={<p className="px-4 py-5 text-sm text-muted sm:px-5">No sent requests</p>}
      >
        {outgoing.items.map((r) => (
          <Row
            key={r.id}
            name={r.user.fullName}
            verified={r.user.verified}
            href={profileHref(r.user)}
            avatarUrl={r.user.avatarUrl}
            sub={personSub(r.user)}
            meta={
              <span className="inline-flex items-center gap-1 font-medium text-pending">
                <Clock3 className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                {since(r.requestedAt) ? `Sent ${since(r.requestedAt)}` : 'Sent'}
              </span>
            }
            actions={
              <button type="button" disabled={busy === r.id} className={QUIET} onClick={() => setWithdrawing(r.id)}>
                Withdraw
              </button>
            }
            detail={r.howMet ? <HowMetLine howMet={r.howMet} sent /> : null}
            below={
              withdrawing === r.id ? (
                <Confirm
                  label={`Withdraw request to ${r.user.fullName}`}
                  text={`Withdraw request? You can't invite ${firstName(r.user)} again for ${WITHDRAW_COOLDOWN_DAYS} days.`}
                  confirm="Withdraw"
                  cancel="Keep request"
                  busy={busy === r.id}
                  onConfirm={() =>
                    void act(r.id, () => withdrawConnection(r.id), () => {
                      setWithdrawing(null);
                      outgoing.remove(r.id);
                    })
                  }
                  onCancel={() => setWithdrawing(null)}
                />
              ) : null
            }
          />
        ))}
      </List>
    </div>
  );
}

function FollowingTab() {
  const state = usePagedList(loadFollowing);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Alert error={error} />
      <List
        state={state}
        label="Loading organisations you follow…"
        empty={
          <Empty icon={Building2} title="Not following any organisations" />
        }
      >
        {state.items.map((f) => (
          <Row
            key={f.id}
            name={f.org.name}
            avatarUrl={f.org.logoUrl}
            square
            sub={f.org.tagline}
            actions={
              <button
                type="button"
                className={QUIET}
                onClick={() => {
                  setError(null);
                  unfollowOrg(f.org.id)
                    .then(() => state.remove(f.id))
                    .catch((cause: unknown) => setError(getErrorMessage(cause)));
                }}
              >
                Unfollow
              </button>
            }
          />
        ))}
      </List>
    </>
  );
}

const REASON_LABEL: Record<SuggestionReason, string> = {
  school: 'Same college or school',
  org: 'Same organisation',
  mutual: 'Mutual connections',
  city: 'Same city',
};

const NO_SUGGESTIONS: Record<NonNullable<Suggestions['reason']>, ReactNode> = {
  no_dob: (
    <>
      Add your date of birth to see people you may know.{' '}
      <Link href="/settings#account-details" className="font-semibold text-primary hover:underline">
        Add it in Settings
      </Link>
    </>
  ),
  age: 'People you may know is not available for accounts under 18.',
  unavailable: 'People you may know is not available for this account.',
};

/** People you may know: up to 10, ranked by what you share, as a grid of cards. */
function SuggestionsTab() {
  const [data, setData] = useState<Suggestions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchSuggestions()
      .then((next) => {
        if (!cancelled) setData(next);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(getErrorMessage(cause));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const [asking, setAsking] = useState<{ userId: string; context: HowMetContext } | null>(null);

  const send = (item: Suggestion, answer?: HowMetAnswer) => {
    setBusy(item.user.id);
    setError(null);
    sendConnectionRequest(item.user.id, answer)
      .then(() => {
        setAsking(null);
        setSent((current) => new Set(current).add(item.user.id));
      })
      .catch((cause: unknown) => setError(getErrorMessage(cause)))
      .finally(() => setBusy(null));
  };

  /** Ask "How do you know them?" first; send straight away when there is no step for this pair. */
  const connect = (item: Suggestion) => {
    setBusy(item.user.id);
    setError(null);
    fetchHowMetContext(item.user.id)
      .then((context) => {
        setBusy(null);
        if (context.mode === 'none') send(item);
        else setAsking({ userId: item.user.id, context });
      })
      .catch(() => {
        setBusy(null);
        send(item);
      });
  };

  if (error && !data) {
    return (
      <p role="alert" className="px-5 py-8 text-center text-sm text-danger">
        {error}
      </p>
    );
  }
  if (!data) return <ListSkeleton label="Loading people you may know…" action />;
  if (data.items.length === 0) {
    return (
      <Empty icon={UserPlus} title="No suggestions yet">
        {data.reason ? NO_SUGGESTIONS[data.reason] : 'Add your college or workplace to get suggestions.'}
      </Empty>
    );
  }
  return (
    <>
      <Alert error={error} />
      <ul className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3">
        {data.items.map((item) => (
          <li key={item.user.id} className="flex flex-col overflow-hidden rounded-lg border border-line bg-white">
            <div aria-hidden="true" className="h-12 bg-line-soft" />
            <div className="-mt-8 flex flex-1 flex-col items-center px-3 pb-3 text-center">
              <span className="rounded-full ring-4 ring-white">
                <Avatar name={item.user.fullName} url={item.user.avatarUrl} size={64} />
              </span>
              <span className="mt-2 inline-flex items-center justify-center gap-1">
                <Link
                  href={profileHref(item.user)}
                  className={`break-words text-sm font-semibold text-ink hover:underline ${FOCUS}`}
                >
                  {item.user.fullName}
                </Link>
                {item.user.verified ? <VerifiedTick /> : null}
              </span>
              <p className="break-words text-xs text-muted">{personSub(item.user)}</p>
              <p className="mt-1.5 text-xs font-medium text-primary">
                {item.reasons.map((reason) => REASON_LABEL[reason]).join(' · ')}
              </p>
              <div role="group" aria-label={item.user.fullName} className="mt-auto w-full pt-3">
                {sent.has(item.user.id) ? (
                  <span className="motion-state inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-full bg-pending-soft text-[13px] font-semibold text-pending">
                    <Clock3 className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                    Request sent
                  </span>
                ) : (
                  <>
                    <button type="button" disabled={busy === item.user.id} className={`${OUTLINE} w-full`} onClick={() => connect(item)}>
                      <UserPlus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                      Connect
                    </button>
                    {asking?.userId === item.user.id ? (
                      <HowMetCard
                        name={item.user.fullName}
                        context={asking.context}
                        busy={busy === item.user.id}
                        error={error}
                        onCancel={() => setAsking(null)}
                        onSend={(answer) => send(item, answer)}
                      />
                    ) : null}
                  </>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

/** People you blocked, so a block can be undone. */
function BlockedTab() {
  const state = usePagedList(loadBlocked);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <Alert error={error} />
      <List
        state={state}
        label="Loading people you blocked…"
        empty={
          <Empty icon={Ban} title="No blocked people" />
        }
      >
        {state.items.map((b) => (
          <Row
            key={b.id}
            name={b.user.fullName}
            verified={b.user.verified}
            href={profileHref(b.user)}
            avatarUrl={b.user.avatarUrl}
            sub={personSub(b.user)}
            meta={since(b.since) ? `Blocked ${since(b.since)}` : null}
            actions={
              <button
                type="button"
                className={QUIET}
                onClick={() => {
                  setError(null);
                  unblockPerson(b.user.id)
                    .then(() => state.remove(b.id))
                    .catch((cause: unknown) => setError(getErrorMessage(cause)));
                }}
              >
                <UserMinus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                Unblock
              </button>
            }
          />
        ))}
      </List>
    </>
  );
}

export default function NetworkPage() {
  const [tab, setTab] = useState<Tab>('connections');
  const current = TABS.find(([value]) => value === tab)!;

  return (
    <AppShell>
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-4 px-4 py-6 sm:px-6 lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:items-start lg:gap-5">
        <aside className={`${CARD} p-3 lg:sticky lg:top-24`}>
          <h1 id="network-heading" className="px-2 pb-2 pt-1 text-base font-semibold text-ink">
            My network
          </h1>
          <div
            role="tablist"
            aria-label="Manage my network"
            aria-orientation="vertical"
            className="no-scrollbar flex gap-1 overflow-x-auto snap-x [mask-image:linear-gradient(to_right,#000_calc(100%-2.5rem),transparent)] lg:snap-none lg:[mask-image:none] lg:flex-col lg:overflow-visible"
            onKeyDown={(event) => {
              // The ARIA tabs pattern: arrows (either axis) move between tabs, Home and End jump to the ends.
              const at = TABS.findIndex(([value]) => value === tab);
              const forward = event.key === 'ArrowRight' || event.key === 'ArrowDown';
              const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp';
              const to = forward
                ? (at + 1) % TABS.length
                : back
                  ? (at - 1 + TABS.length) % TABS.length
                  : event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? TABS.length - 1
                      : -1;
              if (to < 0) return;
              event.preventDefault();
              const next = TABS[to]![0];
              setTab(next);
              document.getElementById(`network-tab-${next}`)?.focus();
            }}
          >
            {TABS.map(([value, label, Icon]) => {
              const selected = tab === value;
              return (
                <button
                  key={value}
                  id={`network-tab-${value}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls="network-panel"
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setTab(value)}
                  className={`flex min-h-[40px] shrink-0 snap-start cursor-pointer items-center touch:min-h-11 gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm transition-colors ${FOCUS} ${
                    selected ? 'bg-primary-soft font-semibold text-primary' : 'font-medium text-muted hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-primary' : 'text-muted'}`} strokeWidth={2} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
          <Link
            href="/search"
            className={`mt-1 hidden items-center gap-2 border-t border-line-soft px-3 pb-1 pt-3 text-sm font-semibold text-primary hover:underline lg:flex ${FOCUS}`}
          >
            Find people
          </Link>
        </aside>

        <section aria-labelledby={`network-tab-${tab}`} className={CARD}>
          <header className="border-b border-line-soft px-4 py-4 sm:px-5">
            <h2 className="text-base font-semibold text-ink">{current[1]}</h2>
          </header>
          <div key={tab} id="network-panel" role="tabpanel" aria-labelledby={`network-tab-${tab}`} className="motion-fade">
            {tab === 'connections' ? <ConnectionsTab /> : null}
            {tab === 'requests' ? <RequestsTab /> : null}
            {tab === 'suggestions' ? <SuggestionsTab /> : null}
            {tab === 'following' ? <FollowingTab /> : null}
            {tab === 'blocked' ? <BlockedTab /> : null}
          </div>
        </section>
      </div>
    </AppShell>
  );
}
