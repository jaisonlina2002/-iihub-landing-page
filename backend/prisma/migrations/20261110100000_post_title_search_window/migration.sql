-- Post title search at 1M posts (Sprint 6 scale evidence).
--
-- Search now runs in two steps (see search.service.ts): (1) scan the newest few thousand
-- published posts through THIS index, which carries the title so the scan is index-only and
-- never touches the heap; a common term fills a page here in milliseconds. (2) Only if that
-- window is too sparse, fall back to the trigram index (posts_search_title_trgm_idx), which
-- is the right tool for rare terms. The planner alone could not choose between the two: for
-- a rare term it estimated 200k matches, walked posts_feed_published_idx and read 1M heap
-- rows (61 s); for a common one it used the trigram bitmap and sorted millions of rows.
--
-- Same keys and predicate as posts_feed_published_idx so the order is stable (published_at,
-- id); INCLUDE (title) is what makes it index-only. Titles are varchar(<=300), far below the
-- index tuple limit.
CREATE INDEX IF NOT EXISTS posts_search_recent_title_idx
  ON posts (published_at DESC, id DESC) INCLUDE (title)
  WHERE status = 'published' AND deleted_at IS NULL;
