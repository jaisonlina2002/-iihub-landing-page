import { BONE, CARD, ShellBarSkeleton, SkeletonAvatar, SkeletonLine, SkeletonRegion, SOFT } from '@/components/ui/Skeleton';

/**
 * Placeholders for the feed while it loads, drawn in the same shapes as the real cards so the page
 * does not jump when the content arrives. They are decoration: each one is hidden from screen
 * readers, and the region that holds them says "Loading" once, in words. The shimmer comes from
 * that region, and only when the person has not asked for reduced motion.
 */

/** One post card: author line, title, two lines of text, and the picture or fact strip. */
export function PostCardSkeleton() {
  return (
    <div aria-hidden="true" data-testid="post-skeleton" className={`${CARD} p-6`}>
      <div className="flex items-center gap-3">
        <SkeletonAvatar size={48} />
        <div className="flex-1 space-y-2">
          <SkeletonLine className="h-4 w-2/5" />
          <SkeletonLine soft className="h-3 w-3/5" />
        </div>
        <div className={`h-6 w-20 rounded-full max-sm:hidden ${SOFT}`} />
      </div>
      <SkeletonLine className="mt-5 h-6 w-4/5" />
      <div className="mt-3 space-y-2">
        <SkeletonLine soft className="h-3.5 w-full" />
        <SkeletonLine soft className="h-3.5 w-11/12" />
      </div>
      <div className={`mt-5 h-24 rounded-xl ${SOFT}`} />
      <div className="mt-4 flex gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className={`h-8 w-16 rounded-full ${SOFT}`} />
        ))}
      </div>
    </div>
  );
}

/** Post cards while the feed (or a page of it) loads, as one busy region. */
export function PostListSkeleton({ count = 3, label = 'Loading the feed…', testId = 'feed-loading' }: { count?: number; label?: string; testId?: string }) {
  return (
    <SkeletonRegion label={label} testId={testId}>
      <div className="space-y-5">
        {Array.from({ length: count }, (_, n) => (
          <PostCardSkeleton key={n} />
        ))}
      </div>
    </SkeletonRegion>
  );
}

function SideCardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className={`${CARD} p-5`}>
      <SkeletonLine className="h-4 w-1/2" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <SkeletonAvatar size={36} />
            <div className="flex-1 space-y-1.5">
              <SkeletonLine className="h-3 w-3/4" />
              <SkeletonLine soft className="h-2.5 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The whole feed page before we know who is signed in: the bar, the profile card, the composer, the
 * filter pills, three post cards and the side panels. Replaces a lone spinner. Also the feed's
 * `loading.tsx`.
 */
export default function FeedPageSkeleton() {
  return (
    <SkeletonRegion label="Loading…" testId="feed-page-skeleton" className="min-h-screen bg-[#F1F4F9]">
      <ShellBarSkeleton />

      <div className="mx-auto grid w-full max-w-[1400px] grid-cols-1 gap-5 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_19rem] xl:grid-cols-[17rem_minmax(0,1fr)_17.5rem]">
        <div className="space-y-5 max-xl:hidden">
          <div className={`${CARD} overflow-hidden`}>
            <div className={`aspect-[4/1] ${BONE}`} />
            <div className="-mt-7 px-5 pb-5">
              <div className="h-14 w-14 rounded-full border-[3px] border-white bg-[#dfe8fb]" />
              <SkeletonLine className="mt-3 h-4 w-3/5" />
              <SkeletonLine soft className="mt-2 h-3 w-4/5" />
              <div className="mt-4 grid grid-cols-3 gap-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className={`h-10 rounded-lg ${SOFT}`} />
                ))}
              </div>
            </div>
          </div>
          <SideCardSkeleton rows={2} />
        </div>

        <div className="min-w-0 space-y-5">
          <div className={`${CARD} p-4`}>
            <div className="flex items-center gap-3">
              <SkeletonAvatar size={44} />
              <div className={`h-11 flex-1 rounded-full ${SOFT}`} />
            </div>
          </div>
          <div className="flex gap-2 overflow-hidden">
            {[88, 120, 104, 96, 112].map((w, i) => (
              <div key={i} style={{ width: w }} className={`h-9 shrink-0 rounded-full ${BONE}`} />
            ))}
          </div>
          {[0, 1, 2].map((n) => (
            <PostCardSkeleton key={n} />
          ))}
        </div>

        <div className="space-y-5 max-lg:hidden">
          <SideCardSkeleton rows={2} />
          <SideCardSkeleton rows={4} />
        </div>
      </div>
    </SkeletonRegion>
  );
}
