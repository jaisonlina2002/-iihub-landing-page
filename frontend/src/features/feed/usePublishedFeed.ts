"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import {
  fetchPublishedFeed,
  type FeedPost,
  type FeedState,
} from "@/features/feed/api/feed";
import { deletePost as deletePostApi } from "@/features/post/api";
import { displayMessage } from "@/shared/api-client/user-message";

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
  /**
   * Deletes one of the reader's posts: it leaves the list at once
   * (optimistic), and comes back to the same place with `notice` set when the
   * server refuses. Resolves either way; it never throws.
   */
  deletePost: (id: string) => Promise<void>;
  /** A one-line message after a failed delete, for the page to show; null otherwise. */
  notice: string | null;
  dismissNotice: () => void;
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
  const [notice, setNotice] = useState<string | null>(null);
  const failedOffset = useRef(0);
  const inflight = useRef(false);
  // The list as last rendered, so a delete can note what it removes synchronously.
  const postsRef = useRef<FeedPost[] | null>(null);
  postsRef.current = posts;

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

  const deletePost = useCallback(async (id: string) => {
    const list = postsRef.current ?? [];
    const index = list.findIndex((p) => p.id === id);
    const back = index >= 0 ? { post: list[index], index } : null;
    setNotice(null);
    if (back) {
      setPosts((current) => (current ? current.filter((p) => p.id !== id) : current));
      setTotal((t) => Math.max(0, t - 1));
    }
    try {
      await deletePostApi(id);
    } catch (error) {
      // Put it back where it was, unless it is somehow there again.
      if (back) {
        setPosts((current) => {
          if (!current || current.some((p) => p.id === id)) return current;
          const next = [...current];
          next.splice(Math.min(back.index, next.length), 0, back.post);
          return next;
        });
        setTotal((t) => t + 1);
      }
      const reason = displayMessage(error, "Please try again.");
      setNotice(`The post could not be deleted. ${reason}`);
    }
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);

  return {
    posts,
    status,
    message,
    total,
    loadingMore,
    refreshing,
    domain,
    setDomain,
    retry,
    refresh,
    loadMore,
    deletePost,
    notice,
    dismissNotice,
  };
}
