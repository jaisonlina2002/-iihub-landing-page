"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  fetchMyFeed,
  type FeedPost,
  type MyFeedState,
} from "@/features/feed/api/feed";

/** One page per ask; the service caps `limit` at 50. */
const PAGE = 20;

export interface MyFeed {
  /** null while loading and after a failed first load — never "empty". */
  posts: FeedPost[] | null;
  status: MyFeedState["status"];
  /** Why a failed load failed, where the API said. */
  message?: string;
  /**
   * The cursor to the next page; null means the account has no more posts.
   * There is no total — the server never counts(*), so neither does this.
   */
  nextCursor: string | null;
  loadingMore: boolean;
  /** The domain pill in force; undefined means All. */
  domain?: string;
  setDomain: (domain: string | undefined) => void;
  /** Repeats the ask that failed. */
  retry: () => void;
  /** Fetches the next page behind the posts already shown. */
  loadMore: () => void;
}

/**
 * One account's own feed (`GET /api/feed?account=mine`): a person's own
 * published posts, or their organisation's / institution's. Paged by keyset
 * cursor rather than offset — each page names where the last one stopped, so
 * a post published mid-scroll can neither duplicate nor skip a row. Same
 * shape as usePublishedFeed otherwise: append pages, one request at a time,
 * every failure keeps a way out, and a failed first load is an error rather
 * than "nothing published yet".
 */
export function useMyFeed(): MyFeed {
  const [domain, setDomainState] = useState<string | undefined>(undefined);
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [status, setStatus] = useState<MyFeedState["status"]>("loading");
  const [message, setMessage] = useState<string | undefined>(undefined);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  /** The cursor the failed ask was on, so retry repeats that page. */
  const failedCursor = useRef<string | null>(null);
  const inflight = useRef(false);

  const load = useCallback(
    (cursor: string | null, domainArg: string | undefined): Promise<void> => {
      if (inflight.current) return Promise.resolve();
      inflight.current = true;
      if (cursor === null) {
        setPosts(null);
        setStatus("loading");
      } else {
        setLoadingMore(true);
      }

      return fetchMyFeed(PAGE, cursor, domainArg ? { domain: domainArg } : {})
        .then((result) => {
          if (result.status === "ready") {
            failedCursor.current = null;
            setStatus("ready");
            setMessage(undefined);
            setNextCursor(result.page.nextCursor);
            setPosts((current) => {
              if (cursor === null) return result.page.posts;
              const base = current ?? [];
              const have = new Set(base.map((p) => p.id));
              return [...base, ...result.page.posts.filter((p) => !have.has(p.id))];
            });
          } else {
            failedCursor.current = cursor;
            setStatus(result.status);
            setMessage(result.status === "unreachable" || result.status === "error" ? result.message : undefined);
            if (cursor === null) setPosts(null);
          }
        })
        .finally(() => {
          inflight.current = false;
          setLoadingMore(false);
        });
    },
    [],
  );

  useEffect(() => {
    void load(null, undefined);
  }, [load]);

  const retry = useCallback(() => void load(failedCursor.current, domain), [domain, load]);

  const setDomain = useCallback(
    (next: string | undefined) => {
      setDomainState(next);
      void load(null, next);
    },
    [load],
  );

  const loadMore = useCallback(() => {
    // No cursor means either "not ready yet" or "no more posts" — both stop.
    if (posts === null || status !== "ready" || nextCursor === null) return;
    void load(nextCursor, domain);
  }, [posts, status, nextCursor, domain, load]);

  return { posts, status, message, nextCursor, loadingMore, domain, setDomain, retry, loadMore };
}
