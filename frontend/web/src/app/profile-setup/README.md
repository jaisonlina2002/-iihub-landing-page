# profile-setup

Page /profile-setup: the step-by-step profile set-up after sign-up, and the form parts it shares with the profile editor.

## What is inside

| Name | What it is |
|---|---|
| `MonthYearField.tsx` | Component: month year field. |
| `ProfilePreview.tsx` | The live "member card" on the left of the profile setup page. |
| `ResumeUpload.tsx` | Component: resume upload. Neutral upload status copy. |
| `StepAbout.tsx` | Component: step about. |
| `StepBackground.tsx` | Component: step background. |
| `StepSkills.tsx` | Component: step skills. |
| `constants.ts` | Exports `ProfileForm`, `PatchForm`, `FormErrors`, `PERSONAS`, `LANGUAGE_LEVELS`... |
| `fromSetup.ts` | Exports `fromSetup` |
| `layout.tsx` | The layout around the pages in this folder. |
| `loading.tsx` | Shown while the page loads. |
| `page.tsx` | The page itself. |
| `skillCatalog.ts` | The skill catalogue behind the profile setup and profile editor. |
| `ui.tsx` | Shared look of the profile setup fields. |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

If the saved profile cannot be loaded, setup blocks editing until it is retried
successfully. Resume uploads cannot overlap while a file is being read.


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
