# create

Writing a post: type fields, uploads, file access.

## What is inside

| Name | What it is |
|---|---|
| `AttachmentUploader.tsx` | Component: attachment uploader. Neutral upload status via `shared/ui/UploadScanStatus`. |
| `AudienceChoice.tsx` | Component: audience choice. |
| `FileAccessToggle.tsx` | Component: file access toggle. Track colour and knob position move together (`left-0.5` / `left-[18px]`). |
| `PostImagesUploader.tsx` | Component: the post's pictures (up to 5) with order, captions and alt text. |
| `NotifyStudentsPanel.tsx` | Component: notify students panel. |
| `TypeFields.tsx` | Component: type fields. |
| `PickerFields.tsx` | Date + time, availability (days and hours) and map location pickers for the create form. |
| `TeamMembersField.tsx` | Shared person picker: search platform members or add someone not on I2HUB; supports single-person and list fields. |

Tests: 3 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
