"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { getErrorMessage } from "@/shared/api-client/client";
import {
  fetchAccessStatus,
  fetchDownloadLink,
  requestAccess,
  type AccessStatus,
} from "@/features/post/api/document-access";
import { attachmentUrl } from "@/features/feed/api/feed";
import { formatDateTime } from "@/shared/utils/preferences";
import { safeNavigationUrl } from "@shared/validation/auth";

/** Where the browser goes to fetch the file; a seam for tests (jsdom cannot navigate). */
export const navigation = {
  go(url: string) {
    const safe = safeNavigationUrl(url);
    if (!safe) return;
    window.location.assign(safe);
  },
};

const ACTION =
  "inline-flex shrink-0 cursor-pointer items-center rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60";

/**
 * The action beside one "on request" file on a post: ask the owner, wait,
 * then download a watermarked copy through a 30-minute link. The post's own
 * managers download it directly. Each state says in plain words what
 * happens next.
 */
export default function DocumentAccessButton({
  postId,
  attachmentId,
  fileName,
}: {
  postId: string;
  attachmentId: string;
  fileName: string;
}) {
  const [status, setStatus] = useState<AccessStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** `keepError`: a refresh after a failure must not hide why it failed. */
  const load = useCallback(async (keepError = false) => {
    try {
      setStatus(await fetchAccessStatus(postId, attachmentId));
      if (!keepError) setError(null);
    } catch (err) {
      setError(getErrorMessage(err) || "Access to this file could not be checked.");
    }
  }, [postId, attachmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function ask() {
    setBusy(true);
    setError(null);
    try {
      const request = await requestAccess(postId, attachmentId);
      setStatus((s) => (s ? { ...s, request } : s));
    } catch (err) {
      setError(getErrorMessage(err) || "Your request was not sent. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    setBusy(true);
    setError(null);
    try {
      const { url } = await fetchDownloadLink(postId, attachmentId);
      navigation.go(url);
    } catch (err) {
      setError(getErrorMessage(err) || "The download could not start. Try again.");
      // The owner may have withdrawn access meanwhile: show the current state.
      void load(true);
    } finally {
      setBusy(false);
    }
  }

  let body: React.ReactNode;
  if (!status) {
    body = error ? null : <span className="text-xs text-[#565e74]">Checking access…</span>;
  } else if (status.isManager || status.access === "open") {
    body = (
      <a href={attachmentUrl(postId, attachmentId)} className={`${ACTION} bg-[#e5eeff] text-primary hover:bg-[#d7e2ff]`}>
        Download<span className="sr-only"> {fileName}</span>
      </a>
    );
  } else {
    const request = status.request;
    const againAt = request?.canRequestAgainAt ? new Date(request.canRequestAgainAt) : null;
    const canAskAgain = !againAt || againAt.getTime() <= Date.now();

    if (!request || ((request.status === "rejected" || request.status === "revoked") && canAskAgain)) {
      body = (
        <div className="flex flex-col items-end gap-1 text-right">
          <button type="button" disabled={busy} onClick={() => void ask()} className={`${ACTION} bg-primary text-white hover:bg-[#4338CA]`}>
            {busy ? "Sending…" : request ? "Ask again" : "Request access"}
            <span className="sr-only"> to {fileName}</span>
          </button>
          <span className="max-w-[16rem] text-xs leading-4 text-[#565e74]">
            The owner will see your name and @username. If approved, a PDF you download carries your @username.{" "}
            <Link href="/privacy" className="font-semibold text-primary hover:underline">
              Privacy
            </Link>
          </span>
        </div>
      );
    } else if (request.status === "pending") {
      body = (
        <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">
          Requested · waiting for the owner
        </span>
      );
    } else if (request.status === "approved") {
      body = (
        <button type="button" disabled={busy} onClick={() => void download()} className={`${ACTION} bg-[#0F172A] text-white hover:bg-[#1E293B]`}>
          {busy ? "Preparing…" : "Download watermarked copy"}
          <span className="sr-only"> of {fileName}</span>
        </button>
      );
    } else {
      body = (
        <span className="text-right text-xs font-medium text-rose-700">
          {request.status === "revoked" ? "Access withdrawn" : "Request declined"}
          {againAt ? ` · ask again after ${formatDateTime(againAt.toISOString())}` : ""}
        </span>
      );
    }
  }

  return (
    <div className="flex flex-col items-end gap-1" data-testid={`document-access-${attachmentId}`}>
      {body}
      {error ? (
        <span role="alert" className="max-w-[16rem] text-right text-xs font-medium text-rose-700">
          {error}
        </span>
      ) : null}
    </div>
  );
}
