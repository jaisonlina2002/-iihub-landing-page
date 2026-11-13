"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { PostsError, discardDraft, listDrafts, type PostRecord } from "./api";
import { displayMessage } from "@/lib/api/user-message";

/** One page per ask; the service allows `limit` up to 50. */
const PAGE = 20;

/**
 * The signed-in account's saved drafts, newest edit first, with a way to
 * throw one away. Pages arrive in order behind what is already shown, and
 * every failure keeps a way out: an alert plus a retry that repeats the
 * exact ask that failed. A failed first load keeps `drafts` null so "error"
 * never masquerades as "the list is empty".
 */
export function useDrafts() {
  const [drafts, setDrafts] = useState<PostRecord[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  /** The offset the failed page was asking for; retry repeats exactly it. */
  const failedOffset = useRef(0);
  /** One request at a time — a double click must not fetch a page twice. */
  const inflight = useRef(false);

  const load = useCallback((offset: number): Promise<void> => {
    if (inflight.current) return Promise.resolve();
    inflight.current = true;
    setError(null);
    if (offset === 0) setDrafts(null); // back to the loading line
    else setLoadingMore(true);

    return listDrafts(PAGE, offset)
      .then((result) => {
        failedOffset.current = 0;
        setTotal(result.total);
        setDrafts((current) => {
          if (offset === 0) return result.drafts;
          // Append, dropping anything already on screen (a delete between
          // pages shifts the server's offsets; ids keep the seam invisible).
          const base = current ?? [];
          const have = new Set(base.map((d) => d.id));
          return [...base, ...result.drafts.filter((d) => !have.has(d.id))];
        });
      })
      .catch((e: unknown) => {
        failedOffset.current = offset;
        if (offset === 0) setDrafts(null);
        setError(e instanceof PostsError ? e.message : "Could not load your drafts.");
      })
      .finally(() => {
        inflight.current = false;
        setLoadingMore(false);
      });
  }, []);

  useEffect(() => {
    void load(0);
  }, [load]);

  /** Ask again — the same question that failed, never a different one. */
  const retry = useCallback(() => void load(failedOffset.current), [load]);

  /** The next page behind the ones already shown, if the server has more. */
  const loadMore = useCallback(() => {
    if (drafts === null || drafts.length >= total) return;
    void load(drafts.length);
  }, [drafts, total, load]);

  /** Removes it from the screen at once and puts it back if the server refuses. */
  const remove = useCallback(
    async (id: string) => {
      const before = drafts;
      setDrafts((current) => (current ?? []).filter((d) => d.id !== id));
      setTotal((n) => Math.max(0, n - 1));
      try {
        await discardDraft(id);
      } catch (e) {
        setDrafts(before);
        setTotal((n) => n + 1);
        setError(displayMessage(e, "Could not delete the draft."));
      }
    },
    [drafts],
  );

  return { drafts, total, error, loadingMore, remove, retry, loadMore };
}
