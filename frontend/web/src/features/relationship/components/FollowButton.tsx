'use client';

import { useEffect, useState } from 'react';

import { getErrorMessage } from '@/shared/api-client/client';
import {
  fetchFollowStatus,
  fetchPostFollowStatus,
  followOrg,
  followPostOrg,
  unfollowOrg,
  unfollowPostOrg,
  type FollowStatus,
} from '@/features/relationship/api/network';

const BASE =
  'inline-flex cursor-pointer items-center justify-center rounded-full font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-60';
/** md: organisation pages. sm: post cards, compact next to the header badges (still a 32px tap target). */
const SIZE = {
  md: 'min-h-[36px] px-4 text-[13px]',
  sm: 'min-h-[44px] px-3 text-xs sm:min-h-[32px]',
} as const;

/**
 * Follow / Following for one organisation. Following needs no approval: the
 * organisation's new posts then reach the person's notifications. Drawn only
 * for individual accounts (an organisation does not follow another), and
 * nothing at all until the server has said which it is.
 *
 * `orgId` on the organisation's page; `postId` on a post card, where the
 * server finds the posting organisation (the feed carries no account ids) and
 * answers canFollow false for a post that is not an organisation's.
 */
type Target = { orgId: string; postId?: never } | { postId: string; orgId?: never };

export default function FollowButton({ size = 'md', ...target }: Target & { size?: keyof typeof SIZE }) {
  const { orgId, postId } = target;
  const [status, setStatus] = useState<FollowStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (orgId ? fetchFollowStatus(orgId) : fetchPostFollowStatus(postId!))
      .then((next) => {
        if (!cancelled) setStatus(next);
      })
      .catch(() => {
        if (!cancelled) setStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, postId]);

  if (!status || !status.canFollow) return null;

  async function toggle() {
    if (!status) return;
    setBusy(true);
    setError(null);
    try {
      if (orgId) await (status.following ? unfollowOrg(orgId) : followOrg(orgId));
      else await (status.following ? unfollowPostOrg(postId!) : followPostOrg(postId!));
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
        className={`${BASE} ${SIZE[size]} ${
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
