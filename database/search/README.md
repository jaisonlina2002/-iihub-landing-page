# search

Search indexes. They are derived data: rebuilt from PostgreSQL, never the only
copy of anything. Owner: search-service.

Today people search runs on PostgreSQL (`backend/apps/search-service/search`).
The plan for the search engine and its indexes is in
`docs/search/search-platform-final-architecture.md` and
`docs/search/search-production-plan.md`; index definitions go here when the
engine is added.
