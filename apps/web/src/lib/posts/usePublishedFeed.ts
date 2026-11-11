"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  fetchPublishedFeed,
  type FeedPost,
  type FeedState,
} from "@/lib/api/feed";

/** One page per ask; the service caps `limit` at 50. */
const PAGE = 20;

export interface PublishedFeed {
  /** null while loading and after a failed first load — never "empty". */
  posts: FeedPost[] | null;
  status: FeedState["status"];
  /** Why a failed load failed, where the API said. */
  message?: string;
  /** Published posts matching the filter, across all pages. */
  total: number;
  loadingMore: boolean;
  /** True while a pull-to-refresh reads the first page again: the page shows skeletons in place of the list. */
  refreshing: boolean;
  /** The domain pill in force; undefined means All. */
  domain?: string;
  setDomain: (domain: string | undefined) => void;
  /** Repeats the ask that failed. */
  retry: () => void;
  /**
   * Reads the first page again (pull to refresh). `refreshing` is on meanwhile, so the page shows
   * skeletons; a failed refresh puts the posts that were there back.
   */
  refresh: () => Promise<void>;
  /** Fetches the next page behind the posts already shown. */
  loadMore: () => void;
}

/**
 * The feed everyone signed in can read: published posts of everyone, drafts
 * of nobody (M2-5-PST-09). Same shape as useDrafts: append pages, one request
 * at a time, every failure keeps a way out, and a failed first load is an
 * error rather than "nothing published yet".
 */
export function usePublishedFeed(): PublishedFeed {
  const [domain, setDomainState] = useState<string | undefined>(undefined);
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [status, setStatus] = useState<FeedState["status"]>("loading");
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const failedOffset = useRef(0);
  const inflight = useRef(false);

  const load = useCallback(
    (offset: number, domainArg: string | undefined, quiet = false): Promise<void> => {
      if (inflight.current) return Promise.resolve();
      inflight.current = true;
      if (quiet) {
        // a refresh: the list stays in memory (a failed refresh brings it back) and the page shows skeletons
        setRefreshing(true);
      } else if (offset === 0) {
        setPosts(null);
        setStatus("loading");
      } else {
        setLoadingMore(true);
      }

      return fetchPublishedFeed(PAGE, offset, domainArg ? { domain: domainArg } : {})
        .then((result) => {
          if (result.status === "ready") {
            failedOffset.current = 0;
            setStatus("ready");
            setMessage(undefined);
            setTotal(result.page.total);
            setPosts((current) => {
              if (offset === 0) return result.page.posts;
              const base = current ?? [];
              const have = new Set(base.map((p) => p.id));
              return [...base, ...result.page.posts.filter((p) => !have.has(p.id))];
            });
          } else {
            // A failed refresh leaves the posts that are already there alone.
            if (quiet) return;
            failedOffset.current = offset;
            setStatus(result.status);
            setMessage(result.status === "unreachable" || result.status === "error" ? result.message : undefined);
            if (offset === 0) setPosts(null);
          }
        })
        .finally(() => {
          inflight.current = false;
          setLoadingMore(false);
          setRefreshing(false);
        });
    },
    [],
  );

  useEffect(() => {
    void load(0, undefined);
  }, [load]);

  const retry = useCallback(() => void load(failedOffset.current, domain), [domain, load]);

  const refresh = useCallback(() => load(0, domain, true), [domain, load]);

  const setDomain = useCallback(
    (next: string | undefined) => {
      setDomainState(next);
      void load(0, next);
    },
    [load],
  );

  const loadMore = useCallback(() => {
    if (posts === null || status !== "ready" || posts.length >= total) return;
    void load(posts.length, domain);
  }, [posts, status, total, domain, load]);

  return { posts, status, message, total, loadingMore, refreshing, domain, setDomain, retry, refresh, loadMore };
}
