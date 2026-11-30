# landing

The public landing page (not a backend service).

## What is inside

| Name | What it is |
|---|---|
| `AudienceTabs.tsx` | Component: audience tabs. |
| `EcosystemMap.tsx` | Component: ecosystem map. |
| `Growth.tsx` | Component: animated 70–20–10 learning mix. |
| `InnovationCycle.tsx` | Component: Three.js 3D Innovation Cycle and 3 C's cards. |
| `LandingNav.tsx` | Component: landing nav. |
| `LandingPage.tsx` | Component: landing page. |
| `LandingThemeToggle.tsx` | Component: landing-only light/dark toggle in the nav. |
| `OpportunitiesCatalog.tsx` | Component: animated Catalog of Opportunities carousel. |
| `landingTheme.ts` | Landing-only theme storage key, DOM helpers and pre-hydration bootstrap. |
| `landing-theme.css` | Landing-only dark palette, scoped to `.landing-theme`. |
| `content.ts` | Exports `NAV_LINKS`, `FACTS`, `AUDIENCES`, `PERSONAS`, `ONE_UPLOAD`... |
| `icons.tsx` | SVG icons used on the landing page. |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
