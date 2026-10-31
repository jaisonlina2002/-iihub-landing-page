"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type ReactElement } from "react";

import AppShell from "@/components/app/AppShell";
import Glyph from "@/components/app/Glyph";
import IconButton from "@/components/app/IconButton";
import { ICON } from "@/components/app/icons";
import {
  fetchWalletHistory,
  walletAccountName,
  walletEntryTitle,
  type WalletEntry,
  type WalletPage,
  type WalletState,
} from "@/lib/api/wallet";

/**
 * Wallet (M2-5-PST-04B): the balance and its ledger, read-only. Online
 * payment is not integrated yet — credits are added by hand by the team — so
 * this screen shows the numbers, explains how they got there, and says top-up
 * is coming soon. There is deliberately no button that changes the balance.
 */

/** The page size the API itself caps at; asking for more changes nothing. */
const PAGE_SIZE = 20;

const TOPUP_NOTICE =
  "Online top-up is coming soon. To get credits for testing, ask your team to add them to your account.";

function Shell({ children }: { children: ReactElement }) {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl px-4 py-8">{children}</div>
    </AppShell>
  );
}

/** One sign in the balance, dated. Nothing here is editable. */
function EntryRow({ entry }: { entry: WalletEntry }) {
  const spent = entry.amount < 0;
  const date = new Date(entry.createdAt);
  const dateLabel = Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return (
    <li className="flex items-center justify-between gap-3 border-b border-slate-100 px-1 py-3 last:border-b-0">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold text-slate-800">{walletEntryTitle(entry)}</p>
        {dateLabel ? <p className="text-xs text-slate-500">{dateLabel}</p> : null}
      </div>
      <p
        aria-label={`${spent ? "Spent" : "Added"} ${Math.abs(entry.amount)} credit${Math.abs(entry.amount) === 1 ? "" : "s"}`}
        className={`shrink-0 font-mono text-sm font-bold ${spent ? "text-rose-600" : "text-emerald-700"}`}
      >
        {spent ? "" : "+"}
        {entry.amount}
      </p>
    </li>
  );
}

export default function WalletPage() {
  const [state, setState] = useState<WalletState>({ status: "loading" });
  const [entries, setEntries] = useState<WalletEntry[]>([]);
  const [page, setPage] = useState<WalletPage | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  const load = useCallback(() => {
    setState({ status: "loading" });
    setEntries([]);
    setPage(null);
    setMoreError(null);
    fetchWalletHistory(PAGE_SIZE, 0).then(setState);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // The first page lands inside `state`; from then on "load more" appends.
  useEffect(() => {
    if (state.status === "ready") {
      setPage(state.page);
      setEntries(state.page.entries);
    }
  }, [state]);

  async function loadMore() {
    if (!page || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    const next = await fetchWalletHistory(PAGE_SIZE, entries.length);
    if (next.status === "ready") {
      setEntries((prev) => [...prev, ...next.page.entries]);
      setPage(next.page);
    } else {
      setMoreError(
        next.status === "expired"
          ? "Your session ended — sign in again to see more."
          : "Could not load more entries.",
      );
    }
    setLoadingMore(false);
  }

  const accountLabel = state.status === "ready" ? walletAccountName(state.page.accountType) : "";
  const hasMore = page !== null && entries.length < page.total;

  return (
    <Shell>
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Wallet</h1>
            <p className="mt-1 text-sm text-slate-500">Your credit balance and how it changed.</p>
          </div>
          <IconButton
            href="/account"
            icon={ICON.back}
            label="Back to My account"
          />
        </div>

        {state.status === "loading" ? (
          <p className="text-center text-sm text-slate-500">Loading…</p>
        ) : null}

        {state.status === "expired" ? (
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <p role="alert" className="text-sm font-medium text-slate-700">
              Your session has ended. Sign in again to see your wallet.
            </p>
            <Link
              href="/login"
              className="inline-block rounded-xl bg-brand-navy px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-ink"
            >
              Sign in again
            </Link>
          </section>
        ) : null}

        {state.status === "unreachable" || state.status === "error" ? (
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <p role="alert" data-testid="wallet-error" className="text-sm font-medium text-rose-700">
              {state.status === "unreachable"
                ? "Could not reach the wallet - the API cannot be reached right now."
                : `Could not load the wallet${state.message ? `: ${state.message}` : "."}`}
            </p>
            <button
              type="button"
              onClick={load}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Try again
            </button>
          </section>
        ) : null}

        {state.status === "unknown" ? (
          <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
            <p role="alert" className="text-sm font-medium text-slate-700">
              The wallet answered without the information it should carry. There is nothing to
              show yet.
            </p>
          </section>
        ) : null}

        {page !== null ? (
          <>
            {/* Balance card: whose side this is, and the server's number. */}
            <section aria-label="Balance" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                <span
                  aria-hidden="true"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-navy text-white"
                >
                  <Glyph d={ICON.coins} className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {`${accountLabel} balance`}
                  </p>
                  <p
                    aria-label={`Balance ${page.balance} credits`}
                    className="text-3xl font-bold text-slate-900"
                  >
                    {page.balance}{" "}
                    <span className="text-base font-semibold text-slate-500">
                      credit{page.balance === 1 ? "" : "s"}
                    </span>
                  </p>
                </div>
              </div>
              <p className="mt-3 text-sm text-slate-600">{TOPUP_NOTICE}</p>
            </section>

            <section aria-label="Credit history" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-1 text-base font-bold text-slate-900">History</h2>
              {entries.length === 0 ? (
                <p data-testid="wallet-empty" className="py-6 text-center text-sm text-slate-500">
                  No credit activity yet. Credits added for you and posts you publish appear here.
                </p>
              ) : (
                <ul>
                  {entries.map((entry) => (
                    <EntryRow key={entry.id} entry={entry} />
                  ))}
                </ul>
              )}
              {hasMore ? (
                <div className="mt-3 text-center">
                  <button
                    type="button"
                    data-testid="wallet-load-more"
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400"
                  >
                    {loadingMore ? "Loading…" : "Load more"}
                  </button>
                </div>
              ) : null}
              {moreError ? (
                <p role="alert" className="mt-2 text-center text-xs font-medium text-rose-700">
                  {moreError}
                </p>
              ) : null}
            </section>
          </>
        ) : null}
      </div>
    </Shell>
  );
}
