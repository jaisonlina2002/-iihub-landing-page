'use client';

import { useEffect, useState } from 'react';

import { getErrorMessage } from '@/shared/api-client/client';
import { fetchFollowStatus, followOrg, unfollowOrg, type FollowStatus } from '@/features/relationship/api/network';

const BASE =
  'inline-flex min-h-[36px] cursor-pointer items-center justify-center rounded-full px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Follow / Following for one organisation. Following needs no approval: the
 * organisation's new posts then reach the person's notifications. Drawn only
 * for individual accounts (an organisation does not follow another), and
 * nothing at all until the server has said which it is.
 */
export default function FollowButton({ orgId }: { orgId: string }) {
  const [status, setStatus] = useState<FollowStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchFollowStatus(orgId)
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [orgId]);

  if (!status || !status.canFollow) return null;

  async function toggle() {
    if (!status) return;
    setBusy(true);
    setError(null);
    try {
      if (status.following) await unfollowOrg(orgId);
      else await followOrg(orgId);
      setStatus({ ...status, following: !status.following });
    } catch (cause) {
      setError(getErrorMessage(cause));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1.5" data-testid="follow-button">
      <button
        type="button"
        aria-pressed={status.following}
        disabled={busy}
        onClick={() => void toggle()}
        className={`${BASE} ${
          status.following
            ? 'border border-line-strong bg-white text-[#2b3a55] hover:bg-[#f4f7ff]'
            : 'bg-primary text-white hover:bg-primary-hover'
        }`}
      >
        {status.following ? 'Following' : 'Follow'}
      </button>
      {error ? (
        <p role="alert" className="text-xs font-medium text-[#b00020]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
