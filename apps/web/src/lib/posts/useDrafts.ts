"use client";

import { useCallback, useEffect, useState } from "react";

import { PostsError, discardDraft, listDrafts, type PostRecord } from "./api";

/** The signed-in account's saved drafts, newest edit first, with a way to throw one away. */
export function useDrafts() {
  const [drafts, setDrafts] = useState<PostRecord[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listDrafts()
      .then((result) => {
        if (!alive) return;
        setDrafts(result.drafts);
        setTotal(result.total);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setDrafts([]);
        setError(e instanceof PostsError ? e.message : "Could not load your drafts.");
      });
    return () => {
      alive = false;
    };
  }, []);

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
        setError(e instanceof Error ? e.message : "Could not delete the draft.");
      }
    },
    [drafts],
  );

  return { drafts, total, error, remove };
}
