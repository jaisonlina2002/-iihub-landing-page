'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';

import AppShell from '@/components/app/AppShell';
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
  type NetworkPage,
  type NetworkPerson,
  type Suggestion,
  type SuggestionReason,
  type Suggestions,
} from '@/lib/api/network';
import { initialsOf } from '@/lib/text';
import { ListSkeleton } from '@/components/app/PageSkeletons';

type Tab = 'connections' | 'requests' | 'suggestions' | 'following' | 'blocked';

const TABS: ReadonlyArray<readonly [Tab, string]> = [
  ['connections', 'Connections'],
  ['requests', 'Requests'],
  ['suggestions', 'People you may know'],
  ['following', 'Following'],
  ['blocked', 'Blocked'],
];

const BUTTON =
  'min-h-[36px] cursor-pointer rounded-full px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] disabled:cursor-not-allowed disabled:opacity-60';
const PRIMARY = `${BUTTON} bg-[#3525cd] text-white hover:bg-[#2b1ea8]`;
const QUIET = `${BUTTON} border border-[#c3ceec] bg-white text-[#2b3a55] hover:bg-[#f4f7ff]`;

function Avatar({ name, url }: { name: string; url: string | null }) {
  return url ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt="" className="h-11 w-11 shrink-0 rounded-full object-cover" />
  ) : (
    <span
      aria-hidden="true"
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#eef2ff] text-sm font-bold text-[#3525cd]"
    >
      {initialsOf(name)}
    </span>
  );
}

function Row({
  name,
  avatarUrl,
  sub,
  actions,
  href,
}: {
  href?: string;
  name: string;
  avatarUrl: string | null;
  sub: string | null;
  actions?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3.5">
      <Avatar name={name} url={avatarUrl} />
      <div className="min-w-0 flex-1">
        {href ? (
          <Link href={href} className="break-words text-sm font-bold text-[#0b1c30] hover:underline">{name}</Link>
        ) : (
          <p className="break-words text-sm font-bold text-[#0b1c30]">{name}</p>
        )}
        {sub ? <p className="break-words text-xs text-slate-500">{sub}</p> : null}
      </div>
      {/* Named after the person, so a screen reader says whose Accept or Block this is. */}
      {actions ? (
        <div role="group" aria-label={name} className="flex items-center gap-2">
          {actions}
        </div>
      ) : null}
    </li>
  );
}

const personSub = (p: NetworkPerson) => [`@${p.username}`, p.location].filter(Boolean).join(' · ');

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

function List<T extends { id: string }>({
  state,
  empty,
  label = 'Loading…',
  children,
}: {
  state: Paged<T>;
  empty: string;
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
  if (state.items.length === 0) return <p className="px-5 py-8 text-center text-sm text-slate-500">{empty}</p>;
  return (
    <>
      <ul className="divide-y divide-slate-100">{children}</ul>
      {state.next ? (
        <div className="flex justify-center border-t border-slate-100 px-5 py-4">
          <button type="button" onClick={() => void state.more()} className={QUIET}>
            Load more
          </button>
        </div>
      ) : null}
    </>
  );
}

const loadConnections = (cursor?: string | null) => fetchConnections(cursor);
const loadIncoming = (cursor?: string | null) => fetchPending('incoming', cursor);
const loadOutgoing = (cursor?: string | null) => fetchPending('outgoing', cursor);
const loadFollowing = (cursor?: string | null) => fetchFollowing(cursor);

function ConnectionsTab() {
  const state = usePagedList(loadConnections);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const block = (connectionId: string, userId: string) => {
    setError(null);
    blockPerson(userId)
      .then(() => {
        setConfirming(null);
        state.remove(connectionId);
      })
      .catch((cause: unknown) => setError(getErrorMessage(cause)));
  };

  return (
    <>
      {error ? (
        <p role="alert" className="px-5 pt-3 text-sm text-[#b00020]">
          {error}
        </p>
      ) : null}
      <List state={state} label="Loading your connections…" empty="No connections yet. Open a profile from the feed to connect, or see People you may know.">
        {state.items.map((c) => (
          <Row
            key={c.id}
            name={c.user.fullName}
            href={`/profile/${encodeURIComponent(c.user.username)}`}
            avatarUrl={c.user.avatarUrl}
            sub={personSub(c.user)}
            actions={
              confirming === c.id ? (
                <>
                  <button type="button" className={PRIMARY} onClick={() => block(c.id, c.user.id)}>
                    Confirm block
                  </button>
                  <button type="button" className={QUIET} onClick={() => setConfirming(null)}>
                    Cancel
                  </button>
                </>
              ) : (
                <button type="button" className={QUIET} onClick={() => setConfirming(c.id)}>
                  Block
                </button>
              )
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
      {error ? (
        <p role="alert" className="px-5 pt-3 text-sm text-[#b00020]">
          {error}
        </p>
      ) : null}
      <h2 className="px-5 pt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Received</h2>
      <List state={incoming} label="Loading requests you received…" empty="No requests waiting for you.">
        {incoming.items.map((r) => (
          <Row
            key={r.id}
            name={r.user.fullName}
            href={`/profile/${encodeURIComponent(r.user.username)}`}
            avatarUrl={r.user.avatarUrl}
            sub={personSub(r.user)}
            actions={
              <>
                <button
                  type="button"
                  disabled={busy === r.id}
                  className={PRIMARY}
                  onClick={() => void act(r.id, () => acceptConnection(r.id), () => incoming.remove(r.id))}
                >
                  Accept
                </button>
                <button
                  type="button"
                  disabled={busy === r.id}
                  className={QUIET}
                  onClick={() => void act(r.id, () => declineConnection(r.id), () => incoming.remove(r.id))}
                >
                  Decline
                </button>
              </>
            }
          />
        ))}
      </List>
      <h2 className="border-t border-slate-100 px-5 pt-4 text-xs font-bold uppercase tracking-wide text-slate-500">Sent</h2>
      <List state={outgoing} label="Loading requests you sent…" empty="You have no pending requests.">
        {outgoing.items.map((r) => (
          <Row
            key={r.id}
            name={r.user.fullName}
            href={`/profile/${encodeURIComponent(r.user.username)}`}
            avatarUrl={r.user.avatarUrl}
            sub={personSub(r.user)}
            actions={
              <button
                type="button"
                disabled={busy === r.id}
                className={QUIET}
                onClick={() => void act(r.id, () => withdrawConnection(r.id), () => outgoing.remove(r.id))}
              >
                Withdraw
              </button>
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
      {error ? (
        <p role="alert" className="px-5 pt-3 text-sm text-[#b00020]">
          {error}
        </p>
      ) : null}
      <List state={state} label="Loading organisations you follow…" empty="You are not following any organisations yet.">
        {state.items.map((f) => (
          <Row
            key={f.id}
            name={f.org.name}
            avatarUrl={f.org.logoUrl}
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

/** People you may know: up to 10, ranked by what you share. */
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
      <p className="px-5 py-8 text-center text-sm text-slate-500">
        {data.reason ? NO_SUGGESTIONS[data.reason] : 'No suggestions yet. Add your college or workplace to your profile to see people you may know.'}
      </p>
    );
  }
  return (
    <>
      {error ? (
        <p role="alert" className="px-5 pt-3 text-sm text-[#b00020]">
          {error}
        </p>
      ) : null}
      <ul className="divide-y divide-slate-100">
        {data.items.map((item) => (
          <Row
            key={item.user.id}
            name={item.user.fullName}
            href={`/profile/${encodeURIComponent(item.user.username)}`}
            avatarUrl={item.user.avatarUrl}
            sub={item.reasons.map((reason) => REASON_LABEL[reason]).join(' \u00b7 ') || personSub(item.user)}
            actions={
              sent.has(item.user.id) ? (
                <span className={`${BUTTON} inline-flex cursor-default items-center border border-[#c3ceec] bg-[#eef2ff] text-[#3525cd]`}>Request sent</span>
              ) : (
                <button type="button" disabled={busy === item.user.id} className={PRIMARY} onClick={() => connect(item)}>
                  Connect
                </button>
              )
            }
          />
        ))}
      </ul>
    </>
  );
}

const loadBlocked = (cursor?: string | null) => fetchBlocked(cursor);

/** People you blocked, so a block can be undone. */
function BlockedTab() {
  const state = usePagedList(loadBlocked);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      {error ? (
        <p role="alert" className="px-5 pt-3 text-sm text-[#b00020]">
          {error}
        </p>
      ) : null}
      <List state={state} label="Loading people you blocked…" empty="You have not blocked anyone.">
        {state.items.map((b) => (
          <Row
            key={b.id}
            name={b.user.fullName}
            href={`/profile/${encodeURIComponent(b.user.username)}`}
            avatarUrl={b.user.avatarUrl}
            sub={personSub(b.user)}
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
  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6 sm:px-6">
        <section
          aria-labelledby="network-heading"
          className="overflow-hidden rounded-2xl border border-[#c3ceec] bg-white shadow-card"
        >
          <div className="border-b border-slate-100 px-5 py-4">
            <h1 id="network-heading" className="text-xl font-black text-[#0b1c30]">
              My network
            </h1>
            <p className="mt-1 text-sm text-slate-500">People you are connected with and organisations you follow.</p>
          </div>

          <div
            role="tablist"
            aria-label="Network"
            className="no-scrollbar flex items-end gap-1 overflow-x-auto border-b border-slate-100 px-5"
            onKeyDown={(event) => {
              // The ARIA tabs pattern: arrows move between tabs, Home and End jump to the ends.
              const at = TABS.findIndex(([value]) => value === tab);
              const to =
                event.key === 'ArrowRight' ? (at + 1) % TABS.length
                : event.key === 'ArrowLeft' ? (at - 1 + TABS.length) % TABS.length
                : event.key === 'Home' ? 0
                : event.key === 'End' ? TABS.length - 1
                : -1;
              if (to < 0) return;
              event.preventDefault();
              const next = TABS[to]![0];
              setTab(next);
              document.getElementById(`network-tab-${next}`)?.focus();
            }}
          >
            {TABS.map(([value, label]) => (
              <button
                key={value}
                id={`network-tab-${value}`}
                type="button"
                role="tab"
                aria-selected={tab === value}
                aria-controls="network-panel"
                tabIndex={tab === value ? 0 : -1}
                onClick={() => setTab(value)}
                className={`relative min-h-[44px] shrink-0 cursor-pointer whitespace-nowrap px-3 pt-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3525cd] ${
                  tab === value ? 'text-[#3525cd]' : 'text-slate-500 hover:text-[#3525cd]'
                }`}
              >
                {label}
                {tab === value ? <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#3525cd]" /> : null}
              </button>
            ))}
          </div>

          <div id="network-panel" role="tabpanel" aria-labelledby={`network-tab-${tab}`}>
            {tab === 'connections' ? <ConnectionsTab /> : null}
            {tab === 'requests' ? <RequestsTab /> : null}
            {tab === 'suggestions' ? <SuggestionsTab /> : null}
            {tab === 'following' ? <FollowingTab /> : null}
            {tab === 'blocked' ? <BlockedTab /> : null}
          </div>

          <div className="border-t border-slate-100 px-5 py-4">
            <Link href="/feed" className="text-sm font-semibold text-[#3525cd] hover:underline">
              Find people in the feed
            </Link>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
