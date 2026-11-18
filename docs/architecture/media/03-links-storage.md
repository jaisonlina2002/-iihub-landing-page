# Media architecture · Links: where GitHub, Drive, YouTube and other links are stored

| | |
|---|---|
| Status | **Proposed** 18 Nov 2026 (follows the approved requirements in Document 1 §6.1) |
| Scope | The four Code & Document Hub links on a post, their preview data and thumbnails |

## 1. Today (Verified (code))

- The four links are plain strings inside `posts.details` (JSONB): `documentPdfUrl`, `githubRepoUrl`, `googleDriveUrl`, `demoVideoUrl`.
- The server checks only that `details` is under 50 KB. URL checks happen in the browser only.
- The author's "Save Repo URLs" edit is saved to **browser localStorage only**, so it never reaches the server.
- There is no preview data and no thumbnail. Videos, including Google Drive videos, are embedded in the browser.

## 2. Where each part will be stored

A link is **text**, not a file. It never goes into the media store. Only a link's small preview thumbnail is a file.

| What | Where | Why |
|---|---|---|
| **The link itself** (the URL the author typed) | PostgreSQL table **`post_links`**, one row per link | Can be edited after publishing, checked by the server, and deleted with the post |
| **Preview data** (title, description, site name, GitHub stars and language, YouTube video id, PDF flag) | PostgreSQL table **`link_previews`**, one row per **distinct URL**, shared by every post that uses it | Fetched once, not once per post; refreshed on a schedule |
| **Preview thumbnail** (YouTube thumbnail, GitHub social image, page image) | Media store **`link-previews/<ab>/<cd>/<preview_id>/<size>.webp`**: the `/srv/media` disk on staging, the link-previews bucket in production | Re-encoded like any image, served from the media host, never hot-linked from the other site |
| **Nothing** about Drive or private content | — | Drive gets a plain card, and the link opens the original. I2HUB never signs in to Google or fetches private files |

`posts.details` keeps the type-specific action links (`applyLink`, `registerLink` and the others). These are not part of the four hub links.

## 3. Table: `post_links`

| Column | Type | Rule |
|---|---|---|
| `id` | uuid, primary key | |
| `post_id` | uuid, FK → `posts`, `ON DELETE CASCADE` | Deleted with the post |
| `kind` | varchar(12) | CHECK: `research` · `github` · `drive` · `demo_video` |
| `url` | varchar(2048) | The author's URL, normalised by the server: `https` only, no user name or password in it, no tracking parameters |
| `host` | varchar(253) | Lower-case host, for checks and abuse reports |
| `preview_id` | uuid, FK → `link_previews`, `ON DELETE SET NULL`, nullable | Empty until the preview is fetched |
| `created_at`, `updated_at` | timestamptz | `updated_at` changes on edit, which drives the "edited" marker |

- **UNIQUE (`post_id`, `kind`)**: one link per field, so at most four per post. The database enforces it, not only the browser.
- **Index on (`preview_id`)**, for the refresh job and for removing a bad preview everywhere.
- Server checks by kind:
  - **`github`**: host `github.com`, path `/<owner>/<repo>`.
  - **`drive`**: host `drive.google.com` or `docs.google.com`.
  - **`research`**: any public `https` URL.
  - **`demo_video`**: any public `https` URL. YouTube is recognised for embedding.

## 4. Table: `link_previews`

| Column | Type | Rule |
|---|---|---|
| `id` | uuid, primary key | |
| `url_hash` | bytea (SHA-256 of the normalised URL), UNIQUE | One preview per URL |
| `url` | varchar(2048) | |
| `kind` | varchar(12) | `youtube` · `github` · `pdf` · `drive` · `page` |
| `status` | varchar(10) | CHECK: `pending` · `ready` · `failed` · `blocked` |
| `title` | varchar(300) | Plain text only, never HTML |
| `description` | varchar(500) | Plain text only |
| `site_name` | varchar(100) | |
| `data` | jsonb (≤ 4 KB) | Kind-specific fields: YouTube `videoId`, GitHub `stars`, `language`, `archived` |
| `thumbnail_asset` | uuid, nullable | Points to the files under `link-previews/` |
| `fetched_at`, `refresh_after` | timestamptz | Refreshed after 7 days, or 1 day for a `failed` preview |
| `fail_count` | int | Stops retrying after 5 failures |

- Partial index on (`refresh_after`) WHERE `status` IN (`pending`, `ready`, `failed`), for the refresh queue.
- **`blocked`** is set by moderation, so a harmful link shows no preview anywhere it is used.
- **Retention:** a preview with no `post_links` row pointing at it is deleted after 30 days, together with its thumbnail files.

## 5. How a preview is filled (background job, never in the request)

1. A post is saved, and its `post_links` rows are written in the same transaction.
2. For a URL with no preview, a `link_previews` row is created with status `pending`, and the job queue picks it up (rule 4 in `AGENTS.md`: no third-party call in a user-facing request).
3. What the worker fetches, by kind:

   | Kind | What is fetched |
   |---|---|
   | YouTube | Official oEmbed (no API key): title and thumbnail. The player is embedded only with `youtube-nocookie.com` |
   | GitHub | Public REST API: name, description, stars, language. With no token the limit is 60 requests an hour; a server token raises it to 5,000. When the limit is reached the job waits rather than failing the post |
   | Drive | **Nothing is fetched.** A plain card with the Drive icon |
   | PDF / other pages | HTML page metadata (title, description, image) |

4. Every fetch is protected against SSRF (the server being tricked into reaching internal addresses):
   - `https` only;
   - the address is resolved and checked again, so private, loopback, link-local and metadata IPs are refused;
   - at most 3 redirects;
   - at most 1 MB read;
   - a 5-second timeout;
   - a fixed user agent.
5. A thumbnail goes through the same image rules as uploads (type sniff, re-encode, metadata strip). It is stored under `link-previews/` and served from the media host.

## 6. Deletion and editing

| Event | What happens |
|---|---|
| Author edits a link | The `post_links` row is updated. A new URL gets its own preview row, and the old preview is cleaned up when no post uses it |
| Author removes a link | Its `post_links` row is deleted |
| Post deleted | `post_links` rows go with it (CASCADE). Previews nobody uses are swept after 30 days |
| Account deleted | Their posts go, and so do their links. Previews are not personal data about the author (they describe a public page), and are swept as above |
| Harmful link reported | Moderation sets the preview to `blocked`. Document 5 decides whether the link is also hidden |

## 7. Moving existing links

A one-time migration reads the four keys from `posts.details`, writes them into `post_links` (only valid `https` URLs that match their kind), and removes the keys from `details`. Invalid values are listed in a report, not dropped silently. The localStorage-only "Save Repo URLs" edit is replaced by a real server endpoint.
