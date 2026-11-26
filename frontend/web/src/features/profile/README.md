# profile

A person's profile: viewing, editing, resume, privacy. Matches backend profile-service.

## What is inside

| Name | What it is |
|---|---|
| `api/` | Calls to profile-service: profile, profile set-up, privacy, a person’s activity, public profiles. |
| `components/` | Profile drawer, panel and editors, certifications, cover, resume export. |
| `applyResume.ts` | Exports `ApplyResumeResult`, `applyResumeToProfile` |
| `certifications.ts` | Exports `emptyCertification` |
| `cover.ts` | Exports `CoverPreset`, `DEFAULT_COVER_CSS`, `COVER_PRESETS`, `coverStyle`, `presetIdOf`... |
| `entries.ts` | Education and work entries of the profile setup: their shape, the MMM-YYYY date rules, validation, and the one-line summaries the preview card shows. |
| `location.ts` | Seven or more digits, allowing spaces, dashes, dots and brackets between them (+91 98765 43210). |
| `persona.ts` | Exports `PersonaMeta`, `personaMeta`, `PersonaProfile`, `personaLine` |
| `privacy.ts` | Privacy settings of a profile: who can see it, and whether the email address and mobile number stay hidden. |
| `resume.ts` | Exports `ProfileDraft`, `ResumeFilled`, `ResumeMergeResult`, `LIMITS`, `mergeResume`... |
| `resumePdf.ts` | Exports `ResumeTemplateId`, `RESUME_TEMPLATES`, `ResumeItem`, `ResumeData`, `I2hubPost`... |
| `sectionVisibility.ts` | Which profile sections the owner shows to other users: a per-section "Show to other users: ON/OFF" switch (About, Skills, Education, Experience, Certifications), set in S |
| `usePrivacySettings.ts` | React hook: privacy settings. |

Tests: 8 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

Resume suggestions in the profile card can be selected before saving; incomplete
education or employment entries are not applied. The resume file itself is
saved on upload, even if suggestions are discarded. The setup screen retains
its existing step-by-step draft review. If the profile cannot be loaded after an
upload, its suggestions can be retried without uploading the file again. Profile
reads and approved saves have timeouts; an uncertain save requires a refresh.
New uploads accept PDF and DOCX only; both upload views check the size,
extension, declared MIME type and file signature before sending. The backend
performs the authoritative checks. PDF extraction remains temporarily disabled.
The profile card can exclude individual suggestions and edit suggested details,
education, work and skills before saving. Certifications and projects are not
currently extracted as suggestions. Its pre-save refresh detects changed
suggestions, but is not an atomic concurrency guard for all profile fields.


_Keep this file current when you add, move or remove files here._
