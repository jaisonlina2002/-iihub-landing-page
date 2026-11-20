import FeedPageSkeleton from '@/components/app/FeedSkeleton';

/** Shown while the feed route loads; the page then shows the same skeleton until the person is known. */
export default function Loading() {
  return <FeedPageSkeleton />;
}
