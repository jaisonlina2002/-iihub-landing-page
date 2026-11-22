# resume

Reading an uploaded resume (PDF or Word) to fill the profile, and storing the file.

## What is inside

| Name | What it is |
|---|---|
| `__fixtures__/` | Sample files the tests read. |
| `pdf-parse.d.ts` | Pdf-parse ships no types for its inner entry point (see resume-text.ts). |
| `resume-file-backfill.service.ts` | Logic for resume file backfill. `ResumeFileBackfillService`: `onApplicationBootstrap()`, `run()` |
| `resume-files.ts` | Exports `resumePath`, `readResumeContent` |
| `resume-parser.ts` | Turns the plain text of a resume into the fields the profile setup asks for. |
| `resume-scan.service.ts` | `ResumeScanService` and `ResumeScanWorker`: the background malware scan of uploaded resumes (async container): clean, infected (file removed at once) or failed; infected and failed rows go after 30 days. Audited. |
| `resume-text.ts` | Exports `UploadedResume`, `RESUME_UPLOAD`, `RESUME_MESSAGES`, `ResumeKind`, `RESUME_CONTENT_TYPES`... |
| `resume-text-extractor.ts` | Where a resume is opened: in the media processor sandbox when MEDIA_PROCESSOR_URL is set (`RemoteResumeTextExtractor`), in-process otherwise. The API keeps only the cheap checks (present, not empty, under 5 MB). |
| `resume.service.ts` | Logic for resume. `ResumeService`: `save()`, `info()`, `download()`, `remove()` |

Tests: 4 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
