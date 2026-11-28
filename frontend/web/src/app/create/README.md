# create

Page /create: writing a new post. Also used for editing (`?draft=<id>`): edit mode never shows the type picker; Back/Close on step 2 leaves the editor (with unsaved-change confirm).

## What is inside

| Name | What it is |
|---|---|
| `layout.tsx` | The layout around the pages in this folder. |
| `loading.tsx` | Shown while the page loads. |
| `page.tsx` | The page itself. |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
