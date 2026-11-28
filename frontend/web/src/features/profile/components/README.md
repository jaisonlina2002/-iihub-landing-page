# components

Profile drawer, panel and editors, certifications, cover, resume export.

## What is inside

| Name | What it is |
|---|---|
| `ActivityLog.tsx` | Component: activity log. |
| `CertificationsEditor.tsx` | Component: certifications editor. |
| `CoverPicker.tsx` | Component: cover picker. |
| `ExportResumeDialog.tsx` | Component: export resume dialog. |
| `PagePicker.tsx` | Component: page picker. |
| `ProfileDrawer.tsx` | Component: profile drawer. |
| `ProfileEditor.tsx` | Component: profile editor. |
| `ProfilePanel.tsx` | Component: profile panel. The headline / institution tag is one line (`truncate` + `title`). |
| `ResumeTemplatePreview.tsx` | Component: resume template preview. |
| `UserLink.tsx` | Component: user link. |
| `profileEvents.ts` | Window events that let any signed-in screen talk to the shell without importing it: open the profile side panel, open the profile editor on one of its sections, and tell |

Tests: 5 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
