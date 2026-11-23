# Media architecture · Document 1 of 6: Requirements, current state and compliance

| | |
|---|---|
| Status | **Approved** 18 Nov 2026 (approval gate 1 passed). Legal items still need counsel |
| Date | 18 November 2026 |
| Scope | All uploaded media and Code & Document Hub links, staging and production |
| Code inspected | `feature/S6-notifications` at `ccb444a4` |
| Next document | Document 2 (storage, infrastructure and cost): `02-storage-infrastructure-cost.md` |

## Summary for approval

Approving this document fixes the requirements that Documents 2–6 will design for:

| Area | What is fixed |
|---|---|
| **Scope** | Post images (at most 5) and post documents (50 MB); profile photo and cover; organisation/institution logo and cover; resumes. No uploaded video (video comes as Demo video links); no chat, comment or verification attachments at launch. |
| **Images** | JPEG, PNG and WebP only. Server re-encodes everything. 20 MB / 40 megapixels per image. A cleaned private master instead of the raw file. Optional alt text. Cropping on every upload. |
| **Links** | The four Code & Document Hub fields as confirmed (§6.1). |
| **Hosting** | Staging on Google Cloud first. Mumbai region. All data in India. Backups to Delhi. Usage-based pricing. |
| **Operations** | Team rotation, no dedicated ops; favour managed or low-maintenance components; 2–4 developer hours a week. |
| **Targets** | Option B: 1-hour RPO, 4-hour RTO, 99.5% uptime. |
| **Workload** | Expected scenario as the planning baseline (assumption). |
| **Launch blockers** | Remove base64 media; central object storage; a real malware scanner. Plus any extra gates you pick in §4. |

Still open, and **not** blocking this approval: monthly cost ceilings (set after Document 2's cost scenarios), the CDN-versus-India decision (D11), and the legal questions for counsel (§7.5).

Every statement below carries one of these labels:

| Label | Meaning |
|---|---|
| **Verified (code)** | Read in the repository at `ccb444a4` |
| **Verified (official)** | Read on an official government page, cited |
| **Team baseline** | Taken from `docs/legal/india-privacy-baseline.md`; not re-verified in this pass |
| **Unverified** | Could not be confirmed from an official source; needs counsel or the official text |
| **Confirmed** | A product decision you gave |
| **Pending** | Waiting for your answer |
| **Recommendation** | My proposal; not a decision until you approve it |

---

## 1. Current architecture (Verified (code))

There are **two unrelated media systems**.

### 1.1 Images stored as base64 text in PostgreSQL

| Media | Column | How it is made | Size cap (server) |
|---|---|---|---|
| Profile photo | `users.avatar_url` (text) | Browser resizes to 256×256 JPEG, sends a `data:image/...` string in JSON (`frontend/web/src/features/media/avatar.ts`) | 60,000 characters (`profile.constants.ts` `AVATAR_MAX_CHARS`) |
| Profile cover | `users.cover_url` | Browser resizes to 1200×300, or a built-in preset id (`lib/profile/cover.ts`) | 250,000 characters |
| Organisation and institution logo and cover | `organizations.logo_url`, `cover_url`; `institutions.logo_url`, `cover_url` | Same pattern; `PUT /api/org/profile/logo`, `PUT /api/org/profile/cover` | 60,000 / 250,000 characters (`organisation.constants.ts`) |
| Google sign-in photo | `users.avatar_url` | Google's photo URL is stored (`google-auth.service.ts`), so it loads from Google | n/a |

These values are returned inside JSON by the feed, search (`people/search.service.ts`), notifications (`ACTOR_SELECT` in `notifications.service.ts`), network lists and profiles. A feed page of 20 posts can carry roughly 1 MB of base64. Browsers cannot cache it.

### 1.2 Files behind a storage interface

`backend/libs/storage/`:

- `ObjectStorage` interface: `put`, `move`, `exists`, `read`, `remove`, `list`. Its comment states an S3-compatible adapter can replace the local one without changing the callers.
- `LocalObjectStorage`: files on disk. The root comes from `POST_ATTACHMENTS_DIR` (staging: `/app/media`, bind-mounted from `/srv/media`, a dedicated VM disk).
- Object keys must be server-generated UUIDs (`STORAGE_KEY_PATTERN`); paths are checked so a key cannot escape the root.
- Areas: `quarantine/` (every upload lands here), `clean/` (the only area that is ever served), `infected/`.

| Media | Route | Limits | Metadata |
|---|---|---|---|
| Post attachments (documents and images, shown as a carousel when several pictures) | `POST /api/posts/:postId/attachments`, one file per request, rate-limited | 50 MB; PDF, DOCX, PPTX, XLSX, PNG, JPG, WebP, ZIP; magic bytes checked (`media/upload-guard.ts`), ZIP contents inspected (`media/zip-inspection.ts`) | `post_attachments` (`storage_ref`, `file_name`, `content_type`, `size_bytes`, `access` open or on_request) |
| Organisation logo (file version) | `POST /api/org/logo` | 2 MB, PNG/JPG, magic bytes checked | `org_logos` |
| Resume | `POST /api/profile/resume` | 5 MB; PDF, DOCX, TXT | `user_resumes.content`: **the file itself is stored as `bytea` in PostgreSQL**, with `scan_status` |

Delivery:

- Post files stream through the API: `GET /api/posts/:postId/attachments/:attachmentId/file`, signed-in only, `Cache-Control: private, no-store`, `Content-Disposition: attachment`, `nosniff`.
- Protected documents: request, owner approval, 30-minute download token, per-reader PDF watermark (`post/document-access/`).
- No CDN, no separate media domain, no public image route.

Background work: no queue for media. An hourly sweep inside the API process deletes temporary uploads older than 1 hour and unreferenced objects older than 24 hours, with a guard that stops if more than half the objects look unreferenced (`attachment-cleanup.service.ts`).

Malware scanning (`storage/malware-scanner.ts`): only two implementations exist.

- `UnavailableMalwareScanner`: production. Every upload stays in quarantine and is never served.
- `SimulatedCleanMalwareScanner`: every other environment, including staging. Files are marked clean **without being scanned**.

The code comments cite ClamAV as the intended scanner. None is integrated.

### 1.3 Code & Document Hub links

Links are strings inside `posts.details` (JSONB):

- The four hub fields: `documentPdfUrl`, `githubRepoUrl`, `googleDriveUrl`, `demoVideoUrl`.
- Type-specific action links: `applyLink`, `registerLink`, plus `repo`, `results`, `archive`, `doi`, `deck`, `briefs` defined in `frontend/web/src/features/post/post-schema.ts`.

Validation exists in the browser only (`^https?://\S+\.\S+`). The server only caps `details` at 50 KB. The author's "Save Repo URLs" edit (`lib/posts/nda.ts`) is written to **browser localStorage only** and never reaches the server. Videos are embedded in the browser (`videoEmbed()` in `CodeDocumentHub.tsx`), including Google Drive, which the confirmed requirements now exclude.

### 1.4 Hosting (Verified (code), plus your statements)

- One VM on GCP running Docker Compose: Caddy, PostgreSQL, Redis, MongoDB, the API and the web app.
- Database data in Docker named volumes on the boot disk. Media on a dedicated disk at `/srv/media`.
- No container CPU or memory limits.
- No configured backup schedule for databases or media: `docs/runbooks/deployment-rollback.md` §3.3 says "confirm the backup schedule with Infra".
- Recently resized to 2 vCPU and 6 GB RAM (your action, 17 Nov). The VM disk is 30 GB (your statement).

---

## 2. Media inventory

### 2.1 Launch scope (Confirmed, 18 Nov 2026)

Media is defined by **where it is uploaded**. Three upload places are in scope:

| Upload place | Media | Kind |
|---|---|---|
| **Post** | Post images | Image |
| | Post documents (file formats) | Document |
| **Profile** | Profile photo, profile cover photo | Image |
| | Organisation / institution logo, organisation / institution cover photo | Image |
| **Resume** | Resume | Document |

Out of the launch design (**Confirmed**, 18 Nov 2026, with a screenshot of the Code & Document Hub):

- **Uploaded videos: not needed.** Video reaches I2HUB only as a **Demo video link** (YouTube, Vimeo, Google Drive or a direct `.mp4` link) in the Code & Document Hub, so there is no video upload, storage or transcoding.
- Chat attachments, comment attachments and verification documents are not part of the launch scope.

The design keeps room to add them later.

Follow-up for Document 4 (**Recommendation**): the Demo video field accepts direct `.mp4` links. Playing a file from an arbitrary host inside I2HUB loads it from that host in the member's browser, which brings tracking and safety concerns. I recommend a **basic link card that opens the original** for direct `.mp4` links, and in-post playback only for officially supported players (YouTube, Vimeo).

### 2.2 Inventory against today's code

Expected storage and bandwidth per category need the workload inputs (§5 F). They are left blank until you answer.

| # | Category | Exists today | Mechanism today | Access today | Decision |
|---|---|---|---|---|---|
| 1 | Profile photos | Yes | Base64 in `users.avatar_url`; Google URL for Google sign-ins | Shown to any signed-in reader, subject to profile visibility | **Launch** |
| 2 | Profile covers | Yes | Base64 or preset id in `users.cover_url` | Public profiles only (`publicCoverOf`) | **Launch** |
| 3 | Post images | Yes | Post attachments (PNG, JPG, WebP), carousel in the feed | Signed-in readers of the post | **Launch** (max 5 per post) |
| 4 | Post videos (uploaded) | No | none; only external video links | n/a | Not in launch scope |
| 5 | Organisation logos | Yes, two systems | Base64 `logo_url` **and** file-based `org_logos` | Public page | **Launch** |
| 6 | Organisation covers | Yes | Base64 `cover_url` | Public page | **Launch** |
| 7 | College and institution logos | Yes | Base64 `institutions.logo_url` | Public page | **Launch** (as the institution logo) |
| 8 | Post documents and PDFs | Yes | Post attachments; open or on-request with watermark | Signed-in readers / approved requesters | **Launch** (50 MB) |
| 9 | Chat attachments | No | Messaging not built (`docs/features/direct-messaging-spec.md` exists) | n/a | Not in launch scope |
| 10 | Comment attachments | No | Comments are text only (`post_comments.body`, 1,000 characters) | n/a | Not in launch scope |
| 11 | Verification documents | No | Organisation verification is by work-email domain; no document upload | n/a | Not in launch scope |
| 12 | Resumes | Yes | `bytea` in `user_resumes` | Owner only | **Launch** |
| 13 | Other found in the code | Link-preview thumbnails (planned in the links design); job-application attachments: **none** (`post_applications.note` holds text only) | | | Link-preview thumbnails: covered by Document 4 |

---

## 3. Gaps found (Verified (code))

| # | Gap | Severity |
|---|---|---|
| G1 | Base64 images in PostgreSQL and in every list response | High |
| G2 | Two organisation-logo systems | Medium |
| G3 | Resumes stored as `bytea` in PostgreSQL | Medium |
| G4 | No server-side image processing: no variants, thumbnails, WebP/AVIF, EXIF/GPS stripping or orientation fix for post images | High (privacy: GPS in photos) |
| G5 | Every image view streams through the API with caching disabled | High at scale |
| G6 | No real malware scanner; staging marks files clean without scanning | **Release blocker** |
| G7 | Files on one VM disk; a second API instance cannot see them | **Release blocker** |
| G8 | No backup for media or databases | High |
| G9 | No media job queue; cleanup runs inside the API process | Medium |
| G10 | One file per request; one size limit across very different file types; no limit on pictures per post | Medium |
| G11 | Google sign-in photos load from Google in members' browsers | Low (privacy) |
| G12 | Link URLs validated only in the browser; "Save Repo URLs" never reaches the server | Medium (bug) |
| G13 | Web content security policy allows any embedded frame, image or media source (`next.config.mjs`) | Medium |

---

## 4. Launch blockers

| Blocker | Why | Status |
|---|---|---|
| **Remove base64 media** from storage and from feed, search and notification responses; migrate existing images | Payload size, caching, database growth | Open |
| **Central object storage** shared by every API instance; the VM disk is not the production source of truth | Multiple instances, durability | Open |
| **Real malware scanner**; unscanned and failed files stay quarantined | Placeholder today | Open |

Proposed additional launch gates (**Recommendation**, for your decision):

| Candidate gate | Why I recommend it |
|---|---|
| Private-file authorisation tests pass, including direct object access and deleted or suspended owners | Prevents exposing resumes and protected documents |
| A backup has been **restored** successfully, not only taken | An untested backup is not a backup |
| Download access logging for private documents | DPDP security logs; investigation of leaks |
| Deletion propagates through database, object storage, cache and CDN within the agreed time | DPDP erasure |
| A security test pass (upload abuse, SSRF, permission tests) | Media is the largest attack surface |

---

## 5. Inputs needed from you

Nothing in Documents 2–6 will assume these values.

| Group | Questions | Status |
|---|---|---|
| A | Launch / later / not needed for each category | **Answered 18 Nov** (§2.1) |
| B | Post image rules | **Answered 18 Nov** (§6.2); points left to me are recommendations for approval |
| C | Monthly budget | **Partly answered** (§5.1): usage-based, pay-per-GB pricing preferred; staging on GCP. No monthly ceilings yet: Document 2 will show cost scenarios for you to set them |
| D | Hosting and data location | **Answered 18 Nov** (§5.1), with one conflict to resolve |
| E | Operations | **Answered 18 Nov** (§5.2) |
| F | Workload assumptions | **Answered 18 Nov**: expected scenario adopted (§5.3) |
| G | Reliability targets | **Answered 18 Nov**: option B (§5.2) |

---

### 5.1 Budget, hosting and data location (answered 18 Nov 2026)

| Question | Answer | Status |
|---|---|---|
| Pricing model | **Usage-based, pay per GB** | Confirmed |
| Monthly ceilings (now, at 100,000 users) | Not set | Pending: Document 2 will present cost scenarios |
| Cloud | **Build and prove everything on staging (Google Cloud) first.** The production cloud is decided after staging | Confirmed |
| Region | **Mumbai, `asia-south1`** | Confirmed |
| All user data and media stay in India | **Yes** | Confirmed |
| Backups copied to a second region | **Yes.** Because data must stay in India, the second region must also be in India: **Delhi, `asia-south2`** | Confirmed (Delhi follows from the India rule) |
| CDN acceptable | **Yes** | Confirmed, with the conflict below |

**Conflict to resolve (decision D11).** A CDN keeps cached copies at its edge locations, and most CDNs, including Google Cloud CDN, have edge locations outside India. "All data stays in India" and "a CDN" therefore pull in opposite directions for personal media (profile photos, covers, post images). Options:

1. **CDN for public media only, after counsel confirms** that edge caching of published images is acceptable. Private documents and resumes are never cached. *(Recommendation, subject to counsel)*
2. **A CDN that can keep edges in India only.** Availability and price to be checked in Document 2.
3. **No CDN at launch.** Media served from Mumbai only; simpler, slower for distant users, more load on our servers.

This ties to counsel question 7 (§7.5).

### 5.2 Operations and reliability (answered 18 Nov 2026)

| Question | Answer | Status |
|---|---|---|
| Who runs storage, scanning, workers, backups | **Any developer on the team**; no dedicated operations engineer | Confirmed |
| Maintenance plan | Left to me | Recommendation below |
| Reliability targets | **Option B (Standard)** | Confirmed |

**Option B targets:**

| Target | Value |
|---|---|
| Maximum data loss (RPO) | **1 hour** |
| Back online within (RTO) | **4 hours** |
| Uptime: uploads and media viewing | **99.5%** (about 3.6 hours down a month) |
| Uptime: private-document access | 99.5% |
| Background processing | Jobs may queue during an outage; none are lost, and they finish within 4 hours of recovery |

What these imply for the design (**Recommendation**):

- Continuous PostgreSQL backups (point-in-time recovery), object versioning, and copies to Delhi.
- One full restore test per month.
- No standby database is required for option B.

**Maintenance plan (Recommendation):**

Because there is no dedicated operations engineer, the design favours **managed or low-maintenance components** wherever the budget allows, and every component must be operable from a written runbook.

- **Weekly duty developer** (rotating):
  - checks the dashboard and alerts each working day;
  - applies security updates in a fixed weekly window;
  - confirms the scanner's virus signatures updated.
- **Monthly** (about half a day): a restore test, a review of storage growth and cost, and a clean-up of failed jobs.
- **Out of hours:** alerts go to the duty developer by email and phone notification; there is no formal on-call. Option B's 4-hour recovery assumes problems outside office hours may wait until the next morning **unless** you add on-call later.
- Budget about **2–4 hours a week** of developer time for media operations at launch. Document 2 will refine this per chosen component.

### 5.3 Workload assumptions (adopted 18 Nov 2026)

There is no usage data yet. These figures are **assumptions** used only to size storage, bandwidth and cost; nothing is hard-coded from them. The **expected** column is the planning baseline (your instruction "Final plan"). The other two columns are kept for sensitivity checks in Documents 2 and 6.

| Per monthly active user | Conservative | **Expected (baseline)** | High growth |
|---|---|---|---|
| Share of registered users active in a month | 20% | **30%** | 45% |
| Images uploaded per month (posts, profile, logos) | 2 | **4** | 8 |
| Documents uploaded per month | 0.2 | **0.5** | 1 |
| Average image upload size | 2 MB | **3 MB** | 5 MB |
| Average stored per image (master + display sizes) | 1.5 MB | **2 MB** | 3 MB |
| Average document size | 1.5 MB | **3 MB** | 8 MB |
| Images viewed per month | 300 | **600** | 1,500 |
| Documents downloaded per month | 2 | **5** | 10 |
| Peak simultaneous uploads (share of users online) | 0.5% | **1%** | 2% |
| User growth per month | 10% | **20%** | 40% |

Resumes: one per user, replaced rather than added. Video: none stored (links only).

Worked example on the baseline, at **100,000 registered users** (assumption, not measured):

| Item | Estimate per month |
|---|---|
| Active users | 30,000 |
| Images uploaded | 120,000 |
| Documents uploaded | 15,000 |
| New storage | **~285 GB** (240 GB images, 45 GB documents) |
| Image views | ~18 million |

Document 2 turns each scenario into storage, bandwidth and cost.

## 6. Confirmed requirements

### 6.1 Code & Document Hub links (Confirmed)

- Exactly four fields, in the current order: Research document, GitHub repository, Google Drive folder or file, Demo video.
- One link per field, so at most four per post. No drag-and-drop reordering.
- Links can be added, edited, replaced and deleted after publishing. A post may carry uploaded media and links together.
- Apply and Register stay separate action fields and do not count towards the four.
- Research document: any valid public HTTPS URL; a PDF URL shows a PDF card.
- GitHub: public repositories, no GitHub App initially; a basic card when metadata is unavailable.
- Google Drive: `drive.google.com` and `docs.google.com`, folders and files, no Google sign-in; clicking opens the original URL. **Drive videos are never embedded or played in I2HUB.**
- Demo video: YouTube, Google Drive (opens the original) and other platforms. In-post playback only where safe and officially supported; otherwise a basic card.
- Links and preview metadata live in PostgreSQL, separate from uploaded media. No fifth "Website" field.

### 6.2 Image rules (all image uploads: post, profile, logo, cover)

| Rule | Value | Status |
|---|---|---|
| Images per post | **At most 5** | Confirmed |
| Reorder and captions on post images | Yes | Confirmed |
| Cropping before upload | **Yes**, for every image upload | Confirmed |
| How cropping works | The browser shows the crop tool with a preset shape per place: profile photo and logo 1:1, profile cover 4:1, organisation cover 4:1, post image free or 1:1 / 4:5 / 16:9. It sends the **image plus the crop rectangle**; the server applies the crop to its own master copy. The crop can be changed later without uploading again, and a modified browser cannot skip the server's checks. | Recommendation |
| Alt text | An **optional** alt-text field (up to 250 characters) on every post image, logo and cover, prompted in the upload screen. Stored in the data model and returned by the API; screen readers use it. Not compulsory at launch, so posting is never blocked. | Recommendation |
| Accepted formats | **JPEG, PNG, WebP.** | Recommendation |
| Formats not accepted | SVG (can carry scripts); GIF (animation and abuse); HEIC/HEIF (decoder licence and patent questions, to be checked in Document 3). Whether iPhone browsers convert HEIC to JPEG on upload will be tested. | Recommendation |
| Safety rule | Every image is **decoded and re-encoded by the server**; the uploaded bytes are never served. Magic bytes are checked, and the decoder runs with pixel and memory limits. Re-encoding removes hidden payloads and all metadata. | Recommendation |
| Maximum image size | **20 MB per image file and at most 40 megapixels.** Covers modern phone cameras; the pixel cap stops "decompression bombs" (a small file that expands to gigabytes). | Recommendation |
| Documents | **50 MB per file** (PDF, DOCX, PPTX, XLSX, ZIP for posts; PDF, DOCX, TXT for resumes) | Confirmed (size); file types as today |
| Originals | Keep a **sanitised master**, not the raw upload: full resolution up to 4,096 px on the long edge, orientation fixed, **EXIF and GPS removed**, re-encoded at high quality, stored privately. The raw file is deleted once the master exists, because it holds location and device data. New sizes can always be made from the master. | Recommendation |
| Display sizes | Set in Document 3 (thumbnail, feed, full view; avatar sizes) | Later document |

---

## 7. Compliance assessment

This is engineering guidance, **not legal advice**. Every legal item needs confirmation by counsel against the official text. The official sites (meity.gov.in, indiacode.nic.in, egazette.gov.in, pib.gov.in) refused automated access from this environment. Two pages were read through a browser and are cited; everything else is labelled.

### 7.1 Digital Personal Data Protection Act 2023 and Rules 2025

| Item | Finding | Label |
|---|---|---|
| Rules notified | Notified 14 November 2025; "an 18-month phased compliance timeline" | **Verified (official)**: [PIB release 2190014](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190014&reg=3&lang=2) |
| Listed by MeitY | "Digital Personal Data Protection Rules 2025", published 14.11.2025 | **Verified (official)**: [MeitY Act and Policies](https://www.meity.gov.in/documents/act-and-policies) |
| Per-rule commencement | Rules 1, 2, 17–21 at once; rule 4 after 12 months; rules 3, 5–16, 22, 23 after 18 months (about 13 May 2027) | **Team baseline**; check against the Gazette text |
| Consent notices | "standalone, clear and simple consent notices that transparently explain the specific purpose" | **Verified (official)**: PIB release |
| Children | "verifiable consent before processing the personal data of children", with limited exemptions | **Verified (official)**: PIB release |
| Rights requests | Respond "within a maximum of 90 days" | **Verified (official)**: PIB release |
| Breach notification | Inform affected individuals promptly, in plain language | **Verified (official)**: PIB release |
| Breach report to the Board within 72 hours | Detailed report within 72 hours | **Team baseline**; verify rule 7 text |
| Security safeguards, logs kept at least one year | Encryption, masking, access control, logs | **Team baseline**; verify rule 6 text |
| Retention / erasure periods for large social platforms | Not confirmed | **Unverified**: counsel |
| Cross-border transfer | Allowed unless restricted by notification; Significant Data Fiduciaries may face localisation "where required" | Restriction: **Team baseline**. Localisation wording: **Verified (official)**, PIB release |
| Significant Data Fiduciary status for I2HUB | Not determined (a government notification decides) | **Unverified**: counsel |

What it means for media (**Recommendation**):

- Photos, resumes and verification documents are personal data. They need a purpose per category, a retention rule, and erasure on account deletion within an agreed time.
- Photos may carry GPS and device data in EXIF. Strip it on upload.
- For children (under 18), no profiling or tracking from media.
- Every processor that receives files (CDN, scanner, storage provider) needs a contract and a recorded location.

### 7.2 IT (Intermediary Guidelines and Digital Media Ethics Code) Rules 2021

| Item | Finding | Label |
|---|---|---|
| Current status | MeitY lists the Rules (updated 23.10.2025), a consultation on synthetically generated information (22.10.2025), and **draft amendments published 30.03.2026** | **Verified (official)**: [MeitY Act and Policies](https://www.meity.gov.in/documents/act-and-policies). Whether the drafts are now in force: **Unverified** |
| Significant social media intermediary threshold | 5 million (50 lakh) registered users in India | **Team baseline** |
| Grievance officer: acknowledge in 24 hours, resolve in 15 days | | **Team baseline** |
| Takedown on court or government order, preservation of removed content, information to agencies, faster timelines for intimate imagery | Specific hours and days | **Unverified**: counsel |
| Proactive tools for CSAM (rule 4(4), significant intermediaries) | Wording ("endeavour to deploy" or stronger) | **Unverified**: counsel |

What it means for media (**Recommendation**): media and links need a report action, a moderation queue, takedown that propagates to storage, cache and CDN, preservation of removed items and their records for the legal period, and an audit trail.

### 7.3 Child-safety (CSAM) obligations

Nothing here could be verified from official text in this pass.

| Law to check | Why it matters | Label |
|---|---|---|
| IT Act 2000, section 67B | Offence of publishing or transmitting sexually explicit material depicting children | **Unverified** |
| POCSO Act 2012 (amended 2019), sections 15, 19, 20 | Storage and reporting duties | **Unverified** |
| POCSO Rules 2020 (reporting of pornographic material involving a child) | Who must report, to whom, what to preserve | **Unverified** |
| National Cyber Crime Reporting Portal | Reporting channel | **Unverified** (page could not be read) |
| Any MeitY or MHA advisory on hash matching | Whether a specific technology is expected | **Unverified**; no technology is assumed mandatory |

Product safeguards to evaluate in Document 5 (**Recommendation**, separate from legal duties):

- Matching against known hashes.
- Human review with restricted access.
- Preservation of evidence.
- Escalation to law enforcement.
- Handling false positives.

### 7.4 Accessibility (Recommendation)

- Alt text stored in the data model and API for every image, not only in the browser.
- Captions or transcripts for uploaded video, if video is approved.
- Keyboard and screen-reader access for carousels and players.

### 7.5 Questions for counsel

1. Which IT Rules timelines apply to I2HUB today, and are the March 2026 draft amendments in force?
2. When does I2HUB become a significant social media intermediary, and what changes for media at that point?
3. What do POCSO and the POCSO Rules require an intermediary to report, to whom, and within what time? What must be preserved, and for how long?
4. Is hash matching for known CSAM legally expected, or a recommended safeguard?
5. What retention periods apply to removed content and its records?
6. Under DPDP, what retention and erasure periods apply to profile media, resumes and verification documents? Is I2HUB likely to be a Significant Data Fiduciary?
7. Are there limits on storing user media outside India, or on cross-region backups?

---

## 8. Retention matrix

To complete after the Group A decisions and counsel's answers. Current behaviour (**Verified (code)**):

| Category | Account deletion today | Post deletion today | Backups |
|---|---|---|---|
| Profile photo and cover | Row deleted with the account | n/a | none configured |
| Post attachments | Records deleted; files removed by the orphan sweep (24 hours) | Cascade to records; files swept | none |
| Organisation logo (file) | Swept after the record goes | n/a | none |
| Resume | Row (with file) deleted with the account | n/a | none |
| Links | Inside the post's `details` | Deleted with the post | none |

---

## 9. Decision register

| ID | Decision | Owner | Status |
|---|---|---|---|
| D1 | Launch scope by upload place | You | **Confirmed** (§2.1) |
| D2 | Post image rules | You | Maximum 5 and cropping **Confirmed**; alt text, formats, size and originals **Approved** with this document (§6.2) |
| D3 | Monthly budgets | You | Pricing model **Confirmed** (pay per GB); ceilings Pending (after Document 2 scenarios) |
| D4 | Hosting, region, data residency, CDN | You | **Confirmed** (§5.1); production cloud chosen after staging |
| D11 | CDN versus India-only data for personal media | You + counsel | Pending (§5.1) |
| D5 | Operations ownership and on-call | You | **Confirmed**: team rotation, no dedicated ops; maintenance plan Recommended (§5.2) |
| D6 | Workload assumptions | You | **Confirmed**: expected scenario as baseline (§5.3) |
| D7 | RPO, RTO, availability targets | You | **Confirmed**: option B (RPO 1 h, RTO 4 h, 99.5%) |
| D8 | Additional launch gates (§4) | You | **Confirmed** 18 Nov: all five candidate gates adopted |
| D9 | Legal positions in §7.5 | Counsel | Pending |
| D10 | Approve Document 1 | You | **Approved** 18 Nov 2026 |

---

## 10. Sources

Official:

- PIB, "Government notifies DPDP Rules to empower citizens and protect privacy", 14 Nov 2025: <https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190014&reg=3&lang=2>
- MeitY, Act and Policies listing: <https://www.meity.gov.in/documents/act-and-policies>

Internal:

- `docs/legal/india-privacy-baseline.md`, `docs/architecture/system-design.md`, `docs/runbooks/deployment-rollback.md`, `infra/server/old-gcp-vm/docker-compose.staging.yml`
- Code paths cited inline (`backend/src/...`, `frontend/web/src/...`)
