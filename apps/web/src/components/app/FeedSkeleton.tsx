/**
 * Placeholders for the feed while it loads, drawn in the same shapes as the real cards so the page
 * does not jump when the content arrives. They are decoration: each one is hidden from screen
 * readers, and the container that holds them says "Loading" once, in words.
 */

const BLOCK = 'rounded bg-[#e5eeff]';
const SOFT = 'rounded bg-[#eff4ff]';
const CARD = 'rounded-2xl border border-[#c3ceec] bg-white shadow-card';

/** One post card: author line, title, two lines of text, and the picture or fact strip. */
export function PostCardSkeleton() {
  return (
    <div aria-hidden="true" data-testid="post-skeleton" className={`${CARD} animate-pulse p-6`}>
      <div className="flex items-center gap-3">
        <div className="h-12 w-12 shrink-0 rounded-full bg-[#e5eeff]" />
        <div className="flex-1 space-y-2">
          <div className={`h-4 w-2/5 ${BLOCK}`} />
          <div className={`h-3 w-3/5 ${SOFT}`} />
        </div>
        <div className="h-6 w-20 rounded-full bg-[#eff4ff] max-sm:hidden" />
      </div>
      <div className={`mt-5 h-6 w-4/5 ${BLOCK}`} />
      <div className="mt-3 space-y-2">
        <div className={`h-3.5 w-full ${SOFT}`} />
        <div className={`h-3.5 w-11/12 ${SOFT}`} />
      </div>
      <div className="mt-5 h-24 rounded-xl bg-[#eff4ff]" />
      <div className="mt-4 flex gap-3">
        <div className="h-8 w-16 rounded-full bg-[#eff4ff]" />
        <div className="h-8 w-16 rounded-full bg-[#eff4ff]" />
        <div className="h-8 w-16 rounded-full bg-[#eff4ff]" />
      </div>
    </div>
  );
}

function SideCardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className={`${CARD} animate-pulse p-5`}>
      <div className={`h-4 w-1/2 ${BLOCK}`} />
      <div className="mt-4 space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="h-9 w-9 shrink-0 rounded-full bg-[#e5eeff]" />
            <div className="flex-1 space-y-1.5">
              <div className={`h-3 w-3/4 ${BLOCK}`} />
              <div className={`h-2.5 w-1/2 ${SOFT}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * The whole feed page before we know who is signed in: the bar, the profile card, the composer, the
 * filter pills, three post cards and the side panels. Replaces a lone spinner.
 */
export default function FeedPageSkeleton() {
  return (
    <div role="status" aria-busy="true" data-testid="feed-page-skeleton" className="min-h-screen bg-[#F1F4F9]">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true">
        <div className="flex h-[3px] w-full">
          <div className="flex-1 bg-[#FF9933]" />
          <div className="flex-1 bg-white" />
          <div className="flex-1 bg-[#128807]" />
        </div>
        <div className="flex h-[60px] items-center justify-between bg-gradient-to-r from-[#0F172A] to-[#1E1B4B] px-3 sm:h-[76px] sm:px-6">
          <div className="h-8 w-28 animate-pulse rounded bg-white/20 sm:h-10 sm:w-40" />
          <div className="hidden h-10 w-full max-w-md animate-pulse rounded-full bg-white/10 sm:block" />
          <div className="flex gap-2">
            <div className="h-9 w-9 animate-pulse rounded-full bg-white/15" />
            <div className="h-9 w-9 animate-pulse rounded-full bg-white/15" />
            <div className="h-9 w-24 animate-pulse rounded-full bg-white/15 max-sm:hidden" />
          </div>
        </div>

        <div className="mx-auto grid w-full max-w-[1280px] grid-cols-1 gap-5 px-3 py-5 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_300px]">
          <div className="space-y-5 max-lg:hidden">
            <div className={`${CARD} animate-pulse overflow-hidden`}>
              <div className="h-20 bg-[#e5eeff]" />
              <div className="-mt-8 px-5 pb-5">
                <div className="h-16 w-16 rounded-full border-4 border-white bg-[#dfe8fb]" />
                <div className={`mt-3 h-4 w-3/5 ${BLOCK}`} />
                <div className={`mt-2 h-3 w-4/5 ${SOFT}`} />
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="h-10 rounded-lg bg-[#eff4ff]" />
                  <div className="h-10 rounded-lg bg-[#eff4ff]" />
                  <div className="h-10 rounded-lg bg-[#eff4ff]" />
                </div>
              </div>
            </div>
            <SideCardSkeleton rows={2} />
          </div>

          <div className="min-w-0 space-y-5">
            <div className={`${CARD} animate-pulse p-4`}>
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 shrink-0 rounded-full bg-[#e5eeff]" />
                <div className="h-11 flex-1 rounded-full bg-[#eff4ff]" />
              </div>
            </div>
            <div className="flex gap-2 overflow-hidden">
              {[88, 120, 104, 96, 112].map((w, i) => (
                <div key={i} style={{ width: w }} className="h-9 shrink-0 animate-pulse rounded-full bg-[#e5eeff]" />
              ))}
            </div>
            {[0, 1, 2].map((n) => (
              <PostCardSkeleton key={n} />
            ))}
          </div>

          <div className="space-y-5 max-xl:hidden">
            <SideCardSkeleton rows={2} />
            <SideCardSkeleton rows={4} />
          </div>
        </div>
      </div>
    </div>
  );
}
