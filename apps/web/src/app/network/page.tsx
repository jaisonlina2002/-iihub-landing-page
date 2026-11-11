'use client';

import Link from 'next/link';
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

import AppShell from '@/components/app/AppShell';
import MoreMenu from '@/components/app/MoreMenu';
import { getErrorMessage } from '@/lib/api/client';
import {
  acceptConnection,
  blockPerson,
  declineConnection,
  fetchBlocked,
  fetchConnections,
  fetchFollowing,
  fetchPending,
  fetchSuggestions,
  sendConnectionRequest,
  unblockPerson,
  unfollowOrg,
  withdrawConnection,
  WITHDRAW_COOLDOWN_DAYS,
  type NetworkPage,
  type NetworkPerson,
  type Suggestion,
  type SuggestionReason,
  type Suggestions,
} from '@/lib/api/network';
import { initialsOf } from '@/lib/text';
import { ListSkeleton } from '@/components/app/PageSkeletons';

/**
 * My network (LinkedIn-style): a "Manage my network" menu on the left (a row of
 * chips on a phone) and the chosen list on the right. Invitations put Accept
 * first; Withdraw and Block are never the main button: Withdraw asks first and
 * says how long the wait is, Block lives in each person's More menu and asks first.
 */

type Tab = 'connections' | 'requests' | 'suggestions' | 'following' | 'blocked';

const TABS: ReadonlyArray<readonly [Tab, string, LucideIcon, string]> = [
  ['connections', 'Connections', Users, 'People you are connected with.'],
  ['requests', 'Requests', Inbox, 'Invitations you received, and the ones you sent.'],
  ['suggestions', 'People you may know', UserPlus, 'People who share your college, workplace, connections or city.'],
  ['following', 'Following', Building2, 'Organisations whose posts reach your notifications.'],
  ['blocked', 'Blocked', Ban, 'People who cannot find you, see your profile or contact you.'],
];

const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd]';
const BUTTON = `inline-flex min-h-[34px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const PRIMARY = `${BUTTON} bg-[#3525cd] text-white hover:bg-[#2b1ea8]`;
const OUTLINE = `${BUTTON} border border-[#3525cd] bg-white text-[#3525cd] hover:bg-[#f5f4ff]`;
const QUIET = `${BUTTON} border border-[#cbd2db] bg-white text-[#374151] hover:border-[#9ca3af] hover:bg-[#f6f7f9]`;
const DANGER = `${BUTTON} bg-[#b00020] text-white hover:bg-[#8f001a]`;
const CARD = 'rounded-xl border border-[#e2e6ec] bg-white';

function Avatar({ name, url, size = 48, square = false }: { name: string; url: string | null; size?: number; square?: boolean }) {
  const shape = square ? 'rounded-xl' : 'rounded-full';
  const style = { width: size, height: size };
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" style={style} className={`shrink-0 object-cover ${shape}`} />
  ) : (
    <span
      aria-hidden="true"
      style={style}
      className={`flex shrink-0 items-center justify-center bg-[#eff4ff] text-sm font-semibold text-[#3525cd] ${shape}`}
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
}: {
  href?: string;
  name: string;
  avatarUrl: string | null;
  sub: string | null;
  /** A quiet third line (when, why). */
  meta?: ReactNode;
  actions?: ReactNode;
  square?: boolean;
  /** Shown under the row (a confirmation). */
  below?: ReactNode;
}) {
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar name={name} url={avatarUrl} square={square} />
        <div className="min-w-0 flex-1">
          {href ? (
            <Link href={href} className={`break-words text-sm font-semibold text-[#0b1c30] hover:underline ${FOCUS}`}>
              {name}
            </Link>
          ) : (
            <p className="break-words text-sm font-bold text-[#0b1c30]">{name}</p>
          )}
          {sub ? <p className="break-words text-[13px] text-[#4b5563]">{sub}</p> : null}
          {meta ? <p className="mt-0.5 text-xs text-[#6b7280]">{meta}</p> : null}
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
    <div role="alertdialog" aria-label={label} className="mt-3 rounded-lg border border-[#e2e6ec] bg-[#f9fafb] p-3 sm:ml-[60px]">
      <p className="text-[13px] leading-5 text-[#374151]">{text}</p>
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
      <Icon className="h-6 w-6 text-[#9ca3af]" strokeWidth={1.6} aria-hidden="true" />
      <p className="mt-2.5 text-sm font-semibold text-[#0b1c30]">{title}</p>
      {children ? <p className="mt-1 max-w-sm text-[13px] text-[#4b5563]">{children}</p> : null}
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
      <p role="alert" className="px-5 py-8 text-center text-sm text-[#b00020]">
        {state.error}
      </p>
    );
  }
  if (state.items.length === 0) return <>{empty}</>;
  return (
    <>
      <ul className="divide-y divide-[#eef0f3]">{children}</ul>
      {state.next ? (
        <div className="flex justify-center border-t border-[#eef0f3] px-5 py-4">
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
    <p role="alert" className="mx-4 mt-3 text-sm text-[#b42318] sm:mx-5">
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
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const block = (connectionId: string, userId: string) => {
    setError(null);
    setBusy(true);
    blockPerson(userId)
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
          <Empty icon={Users} title="No connections yet">
            Connect from a profile, a post or People you may know.
          </Empty>
        }
      >
        {state.items.map((c) => (
          <Row
            key={c.id}
            name={c.user.fullName}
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
                      label: 'Block',
                      danger: true,
                      icon: <Ban className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden="true" />,
                      onSelect: () => setConfirming(c.id),
                    },
                  ]}
                />
              </>
            }
            below={
              confirming === c.id ? (
                <Confirm
                  label={`Block ${c.user.fullName}`}
                  text={`Block ${firstName(c.user)}? Your connection ends, and they can no longer find you, see your profile or contact you. You can unblock them later from Blocked.`}
                  confirm="Confirm block"
                  cancel="Cancel"
                  busy={busy}
                  onConfirm={() => block(c.id, c.user.id)}
                  onCancel={() => setConfirming(null)}
                />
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
      <h3 className="px-4 pt-4 text-[13px] font-semibold text-[#0b1c30] sm:px-5">Received</h3>
      <List
        state={incoming}
        label="Loading requests you received…"
        empty={<p className="px-4 py-5 text-sm text-[#565e74] sm:px-5">No invitations waiting for you.</p>}
      >
        {incoming.items.map((r) => (
          <Row
            key={r.id}
            name={r.user.fullName}
            href={profileHref(r.user)}
            avatarUrl={r.user.avatarUrl}
            sub={personSub(r.user)}
            meta={since(r.requestedAt) ? `Wants to connect · ${since(r.requestedAt)}` : 'Wants to connect'}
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

      <h3 className="mt-2 border-t border-[#eef0f3] px-4 pt-4 text-[13px] font-semibold text-[#0b1c30] sm:px-5">Sent</h3>
      <List
        state={outgoing}
        label="Loading requests you sent…"
        empty={<p className="px-4 py-5 text-sm text-[#565e74] sm:px-5">You have no pending requests.</p>}
      >
        {outgoing.items.map((r) => (
          <Row
            key={r.id}
            name={r.user.fullName}
            href={profileHref(r.user)}
            avatarUrl={r.user.avatarUrl}
            sub={personSub(r.user)}
            meta={
              <span className="inline-flex items-center gap-1">
                <Clock3 className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden="true" />
                {since(r.requestedAt) ? `Sent ${since(r.requestedAt)}` : 'Sent'}
              </span>
            }
            actions={
              <button type="button" disabled={busy === r.id} className={QUIET} onClick={() => setWithdrawing(r.id)}>
                Withdraw
              </button>
            }
            below={
              withdrawing === r.id ? (
                <Confirm
                  label={`Withdraw request to ${r.user.fullName}`}
                  text={`Withdraw your request to ${firstName(r.user)}? It disappears from their invitations, and you cannot send them a new request for ${WITHDRAW_COOLDOWN_DAYS} days.`}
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
          <Empty icon={Building2} title="You are not following any organisations yet">
            Follow an organisation from its page to see its posts in your notifications.
          </Empty>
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
      <Link href="/settings#account-details" className="font-semibold text-[#3525cd] hover:underline">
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

  const connect = (item: Suggestion) => {
    setBusy(item.user.id);
    setError(null);
    sendConnectionRequest(item.user.id)
      .then(() => setSent((current) => new Set(current).add(item.user.id)))
      .catch((cause: unknown) => setError(getErrorMessage(cause)))
      .finally(() => setBusy(null));
  };

  if (error && !data) {
    return (
      <p role="alert" className="px-5 py-8 text-center text-sm text-[#b00020]">
        {error}
      </p>
    );
  }
  if (!data) return <ListSkeleton label="Loading people you may know…" action />;
  if (data.items.length === 0) {
    return (
      <Empty icon={UserPlus} title="No suggestions yet">
        {data.reason ? NO_SUGGESTIONS[data.reason] : 'Add your college or workplace to your profile to see people you may know.'}
      </Empty>
    );
  }
  return (
    <>
      <Alert error={error} />
      <ul className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3">
        {data.items.map((item) => (
          <li key={item.user.id} className="flex flex-col overflow-hidden rounded-lg border border-[#e2e6ec] bg-white">
            <div aria-hidden="true" className="h-12 bg-[#eef0f3]" />
            <div className="-mt-8 flex flex-1 flex-col items-center px-3 pb-3 text-center">
              <span className="rounded-full ring-4 ring-white">
                <Avatar name={item.user.fullName} url={item.user.avatarUrl} size={64} />
              </span>
              <Link
                href={profileHref(item.user)}
                className={`mt-2 break-words text-sm font-semibold text-[#0b1c30] hover:underline ${FOCUS}`}
              >
                {item.user.fullName}
              </Link>
              <p className="break-words text-xs text-[#4b5563]">{personSub(item.user)}</p>
              <p className="mt-1.5 text-xs text-[#6b7280]">
                {item.reasons.map((reason) => REASON_LABEL[reason]).join(' · ')}
              </p>
              <div role="group" aria-label={item.user.fullName} className="mt-auto w-full pt-3">
                {sent.has(item.user.id) ? (
                  <span className="inline-flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-full border border-[#cbd2db] text-[13px] font-semibold text-[#4b5563]">
                    <Clock3 className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                    Request sent
                  </span>
                ) : (
                  <button type="button" disabled={busy === item.user.id} className={`${OUTLINE} w-full`} onClick={() => connect(item)}>
                    <UserPlus className="h-4 w-4" strokeWidth={2.2} aria-hidden="true" />
                    Connect
                  </button>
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
          <Empty icon={Ban} title="You have not blocked anyone">
            Block someone from the More menu on their profile or in your connections.
          </Empty>
        }
      >
        {state.items.map((b) => (
          <Row
            key={b.id}
            name={b.user.fullName}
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
      <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 py-6 sm:px-6 lg:grid-cols-[16.5rem_minmax(0,1fr)] lg:items-start lg:gap-5">
        <aside className={`${CARD} p-3 lg:sticky lg:top-24`}>
          <h1 id="network-heading" className="px-2 pb-2 pt-1 text-base font-semibold text-[#0b1c30]">
            My network
          </h1>
          <div
            role="tablist"
            aria-label="Manage my network"
            aria-orientation="vertical"
            className="no-scrollbar flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible"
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
                  className={`flex min-h-[40px] shrink-0 cursor-pointer items-center gap-2.5 whitespace-nowrap rounded-lg px-3 text-sm transition-colors ${FOCUS} ${
                    selected ? 'bg-[#eff4ff] font-semibold text-[#3525cd]' : 'font-medium text-[#4b5563] hover:bg-[#f6f7f9] hover:text-[#0b1c30]'
                  }`}
                >
                  <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-[#3525cd]' : 'text-[#6b7280]'}`} strokeWidth={2} aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
          <Link
            href="/search"
            className={`mt-1 hidden items-center gap-2 border-t border-[#eef0f3] px-3 pb-1 pt-3 text-sm font-semibold text-[#3525cd] hover:underline lg:flex ${FOCUS}`}
          >
            Find people
          </Link>
        </aside>

        <section aria-labelledby={`network-tab-${tab}`} className={CARD}>
          <header className="border-b border-[#eef0f3] px-4 py-4 sm:px-5">
            <h2 className="text-base font-semibold text-[#0b1c30]">{current[1]}</h2>
            <p className="mt-0.5 text-[13px] text-[#6b7280]">{current[3]}</p>
          </header>
          <div id="network-panel" role="tabpanel" aria-labelledby={`network-tab-${tab}`}>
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
