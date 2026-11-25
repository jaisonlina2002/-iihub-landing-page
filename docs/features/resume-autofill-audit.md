# Resume autofill audit — Jaison Abishek resume

Date: 2026-11-25
Branch: `fix/resume-autofill-audit`
Status: implemented and verified locally; not committed or pushed.

## Scope

The source of truth was `/Users/jaisonabishek/Downloads/Jaison_Resume_N_2026.pdf`. The affected profile is `jaison.abishek` (`e3016d04-9014-4e7d-a433-e120632a5ef7`), and the resume import used for the final verification is `8437a78e-1a3f-4589-944c-39dc7e129414`.

The requested six profile sections are About, Location, LinkedIn, Skills, Education and Experience. Certifications were also checked because unrelated certification rows were visible before the fix.

## Root cause

1. **No persistent import identity.** Resume reconciliation compared a new parse against a re-parse of the file it replaced. It could not tell which rows or JSON fields belonged to an earlier resume, so old resume rows and manual-looking rows survived as if they were current.
2. **Hidden legacy values leaked into read paths.** Both setup and public-profile reads treated any `legacyReview` entry as a request to show an empty value, even when the current value was owned by the latest resume import. This hid the correct About, Location, LinkedIn and Skills after a successful apply.
3. **Review decisions could mutate the wrong value.** `keep` removed the private review entry without restoring the legacy value, and `discard` cleared the live profile value even when the discarded entry was only hidden legacy data.
4. **Certifications were not reviewed when the resume had none.** Existing certification rows stayed active unless a replacement certification was parsed.
5. **Repeated imports overwrote provenance.** Reapplying the same import could replace the preserved legacy value with the current resume value, so the review panel stopped showing what had actually been hidden.
6. **PDF annotation links were lost.** The LinkedIn URL was present as a PDF link annotation, but extraction results did not pass `links` through the processor, extractor, service and parser.
7. **Idempotent replays returned a misleading summary.** A checksum repeat could report the original applied counts even though no row changed.

## Technical fix

- Added import provenance and review state:
  - `database/postgres/baseline/migrations/20261124120000_resume_import_provenance/migration.sql`
  - `database/postgres/baseline/migrations/20261124130000_resume_review_state/migration.sql`
  - `database/postgres/baseline/schema.prisma`
- Added durable ownership in `backend/apps/profile-service/profile/resume/resume.service.ts` and `backend/apps/profile-service/profile/resume/resume-import.ts`.
- Corrected section planning, hidden-row retention and zero-count replays in `backend/apps/profile-service/profile/resume/resume-profile-sync.ts:133`.
- Corrected setup reads, review reads and keep/discard semantics in `backend/apps/profile-service/profile/profile.service.ts:224`, `profile.service.ts:255`, `profile.service.ts:772` and `profile.service.ts:863`.
- Corrected public-profile visibility for current resume-owned fields in `backend/apps/profile-service/people/people.service.ts:72` and `people.service.ts:103`.
- Passed PDF link annotations through extraction and parsing in `backend/apps/profile-service/profile/resume/resume-text.ts:233`, `resume-text-extractor.ts:92` and `resume-parser.ts:1952`.
- Added the owner-only review API in `backend/apps/profile-service/profile/profile.controller.ts:125`.
- Added the review UI and client:
  - `frontend/web/src/features/profile/api/profileSetup.ts:562`
  - `frontend/web/src/app/profile-setup/ResumeReview.tsx:62`
  - `frontend/web/src/app/profile-setup/page.tsx:730`
- Hidden rows are retained with `review_state='review'` and shown in a private review panel. No legacy row is deleted without an explicit confirmed discard.
- Rate limiting was checked: `RateLimitGuard` is registered globally in `backend/apps/identity-service/auth/auth.module.ts`; authenticated requests use the per-user floor plus a loose per-IP ceiling, so the new session-only review routes do not introduce a per-campus-IP shared bucket.

## Exact extracted resume JSON

Produced from the real PDF with the project's PDF.js reader. The complete artifact is also at `/var/folders/2m/05_vv2xx3slfbcx0h13j92n40000gn/T/opencode/resume-parsed.json`.

```json
{
  "kind": "pdf",
  "links": {
    "linkedin": "https://www.linkedin.com/in/jaison-abishek-19215b220/"
  },
  "textLength": 4476,
  "parsed": {
    "education": [
      {
        "institution": "Thiagarajar College of Engineering",
        "level": "bachelor",
        "degree": "Bachelor of Technology – Information Technology",
        "startYear": 2021,
        "endYear": 2025,
        "field": "Information Technology",
        "location": "Madurai, India"
      }
    ],
    "experience": [
      {
        "organisation": "VDart",
        "title": "Associate Data Analyst Intern",
        "startYear": 2025,
        "startMonth": 12,
        "endYear": 2026,
        "endMonth": 5,
        "location": "Trichy, India",
        "highlights": [
          "Developed interactive dashboards and KPI reports using Power BI, Excel, and SQL.",
          "Performed advanced data analysis to identify trends and generate insights.",
          "Improved reporting accuracy through structured data management.",
          "Collaborated with stakeholders to enhance operational efficiency."
        ]
      },
      {
        "organisation": "Main Flow Service and Technologies",
        "title": "Data Analyst Intern",
        "startYear": 2024,
        "startMonth": 6,
        "endYear": 2024,
        "endMonth": 8,
        "location": "Remote",
        "highlights": [
          "Analyzed datasets using Excel and Python to uncover patterns and trends.",
          "Created visual dashboards for improved reporting clarity.",
          "Streamlined data processing operations."
        ]
      },
      {
        "organisation": "Trichy International Airport",
        "title": "Air Traffic Control Intern",
        "startYear": 2024,
        "endYear": 2024,
        "startMonth": 7,
        "endMonth": 7,
        "location": "Trichy, India",
        "highlights": [
          "Observed aircraft movement coordination and runway operations.",
          "Studied aviation safety procedures and monitoring systems.",
          "Gained exposure to air traffic management workflows."
        ]
      }
    ],
    "skills": [
      "Power BI",
      "Excel Reporting",
      "SQL",
      "Data Visualization",
      "KPI Dashboards",
      "Python",
      "Java",
      "HTML",
      "CSS",
      "JavaScript",
      "React.js",
      "Redux",
      "Node.js",
      "PHP",
      "Bootstrap",
      "Tailwind CSS",
      "MySQL",
      "MongoDB",
      "IoT Systems",
      "GitHub",
      "Dashboard Development",
      "LLM-powered Chatbot",
      "LLM Service",
      "Embedding Service",
      "Cline",
      "ChatBox AI",
      "GitHub Copilot",
      "Claude AI",
      "Julius AI",
      "Power BI AI Insights",
      "SQL AI Assist",
      "Python AI Libraries",
      "VS Code IntelliSense AI",
      "Air Traffic Management",
      "Aviation Systems",
      "AI Applications"
    ],
    "languages": [],
    "projects": [
      {
        "name": "CareConnect — Doctor Consulting System & Patient Feedback Platform",
        "date": "In Progress",
        "subtitle": "Healthcare Technology Platform",
        "description": "Developing an integrated patient-care system featuring secure consultation workflows, doctor updates, appointment management, and structured feedback analytics.\nImplementing CareBot, an LLM-powered portal assistant, to guide patients through appointments, reports, and follow-up actions using contextual AI responses.\nDesigning a modular backend with embeddings, automated PDF generation, branded communication templates, and email notifications for patient onboarding and doctor updates.\nEnhancing patient experience through privacy-first access, clear navigation flows, and automated guidance across the care journey."
      },
      {
        "name": "SMART FLY — Next Generation Airline System",
        "date": "In Progress",
        "subtitle": "Aviation Technology Platform",
        "description": "Designed an integrated airline platform for baggage tracking and passenger updates.\nDeveloped workflow concepts for airline staff and ramp operations.\nImproved operational efficiency through automation."
      },
      {
        "name": "Next-Gen Runway Safety System",
        "date": "2024",
        "subtitle": "IoT-based Aviation Safety System",
        "description": "Engineered an IoT-based runway safety solution using smart communication protocols.\nIntegrated sensors and real-time monitoring technologies."
      },
      {
        "name": "AI Medical Insurance Fraud Detection",
        "date": "2024",
        "subtitle": "AI Fraud Detection Framework",
        "description": "Developed an AI-powered fraud detection framework using CNN, BERT, OCR, and NLP.\nDesigned intelligent verification workflows for suspicious claims."
      },
      {
        "name": "Fabric Defect Detection System",
        "date": "2024",
        "subtitle": "Computer Vision for Textile Inspection",
        "description": "Built a textile defect detection system using YOLO and Python.\nImproved inspection efficiency through automation."
      },
      {
        "name": "Airline Reservation System",
        "date": "2023",
        "subtitle": "Web-based Airline Booking System",
        "description": "Developed a booking system using HTML, CSS, JavaScript, PHP, and MySQL.\nImplemented booking workflows, flight scheduling, and ticket management."
      }
    ],
    "achievements": [
      "Served as Office Bearer of IoT Club (2021–2025), later promoted to Senior General Secretary.",
      "Led technical teams, mentored juniors, and coordinated innovation events.",
      "Managed club operations and student engagement activities.",
      "Participated in ideathons focused on aviation systems and smart technologies.",
      "Developed multiple real-world projects involving AI, IoT, aviation safety, and automation."
    ],
    "fullName": "JAISON ABISHEK",
    "email": "jaisonabishek07@gmail.com",
    "location": "Trichy, Tamil Nadu",
    "about": "Results-driven Data Analyst and Information Technology graduate with hands-on experience in Power BI, Excel reporting, SQL, Python analytics, aviation systems, IoT safety technologies, and AI-powered applications. Skilled in building dashboards, optimizing workflows, and delivering actionable insights. Passionate about leveraging analytics, automation, and intelligent systems to solve real-world operational challenges.",
    "linkedin": "https://www.linkedin.com/in/jaison-abishek-19215b220/"
  }
}
```

## Before and after

| Section | Before | After |
|---|---|---|
| About | `Backend and Data Engineer with 1.5+ years...` | Resume summary beginning `Results-driven Data Analyst and Information Technology graduate...` |
| Location | `Trichy, India` | `Trichy, Tamil Nadu` |
| LinkedIn | `https://linkedin.com/in/mdsarjun2004` | `https://www.linkedin.com/in/jaison-abishek-19215b220/` |
| Skills | 30 legacy backend/data skills including `TypeScript`, `NestJS`, `Microservices`, `Zig` | First 30 resume skills from `Power BI` through `Power BI AI Insights` |
| Education | Hidden legacy rows also existed: Example Test University, Bishop Heber College, Corrected Review Test College | Active: Thiagarajar College of Engineering only; the three legacy rows are in private review |
| Experience | Hidden legacy rows also existed: CredoPay, Example Test Company, Review Test Company, Indian Innovators Hub (IIHUB) | Active: VDart, Main Flow Service and Technologies, Trichy International Airport; the four legacy rows are in private review |
| Certifications | Four unrelated IBM/Cognitive Class/Softlogic Systems/GUVI certifications | Active: 0; all four preserved in private review |

The active experience order in `/api/profile/setup` is by end year/start year, so it reads Main Flow, Trichy Airport, then VDart. The public profile headline correctly uses the latest job, VDart.

Review fields preserved and still visible only to the owner: About, Location, LinkedIn, Skills, Certifications. Review section counts: 3 education rows, 4 experience rows. Skipped skills: `SQL AI Assist`, `Python AI Libraries`, `VS Code IntelliSense AI`, `Air Traffic Management`, `Aviation Systems`, `AI Applications`.

## Verification evidence

### Gates

- Full backend Jest: `2 skipped, 164 passed, 164 of 166 total`; `3 skipped, 2192 passed, 2195 total`. First run in the shared local database flaked on the org-logo scanner test and one profile-setup count; focused profile-service suite and a clean rerun passed.
- Profile-service subset: `17 passed`; `316 tests passed`.
- Focused backend suite after review fixes: `4 passed`; `86 tests passed`.
- Backend TypeScript: `npx tsc --noEmit -p tsconfig.json` passed.
- Backend lint: `npm run lint` passed.
- Prisma: `npx prisma validate --schema ../database/postgres/baseline/schema.prisma` passed; `npx prisma migrate deploy` reported no pending migrations.
- Frontend Jest: `151 passed`; `1473 tests passed`.
- Frontend TypeScript: `npx tsc --noEmit` passed.
- Frontend lint: `npx next lint` passed with one pre-existing warning at `frontend/web/src/features/identity/components/account/AccountSections.tsx:355:10`.

### Browser

Headless Chrome with CDP was used against local Next on `http://localhost:3000`.

- `http://localhost:3000/profile/jaison.abishek`: all expected strings present; no hidden legacy strings visible; screenshot `cdp-profile.png`.
- `http://localhost:3000/profile-setup`: correct resume upload state, About text and private review panel; screenshot `cdp-setup.png`.
- Re-uploading the same PDF through the file input returned `Everything in this resume was already on your profile.` and left the public profile unchanged; screenshot `cdp-repeat-upload.png`.

Screenshots are under `/var/folders/2m/05_vv2xx3slfbcx0h13j92n40000gn/T/opencode/`.

## Legal and privacy checklist

- No email, phone or date of birth is returned by the public profile read.
- Hidden legacy data is not deleted; it is retained in a private, owner-only review panel until explicit confirmation.
- Review actions write audit records through the existing audit service.
- No new processor or third-party recipient was introduced.
- No behavioural profiling, tracking or targeted advertising was added.
- Retention follows the account (`ON DELETE CASCADE`) and existing resume deletion path; hidden rows remain reachable until the owner chooses.
- Plain language appears at the point of choice in the setup page and links to the privacy notice.

## Product decisions

- **Manual values on import (accepted 2026-11-25):** when an uploaded resume supplies a value for a field the person entered manually, the resume value is written and the previous manual value is retained in `legacyReview` so the person can restore it from the review panel. The tests cover preservation when the resume has no value for the field; overwrite with a reviewable restore is the agreed behaviour, not a defect.
- **Review-state migration:** pre-existing `source='manual'` Education/Employment rows stay `active` and visible. Only stale resume-imported rows are hidden pending review.

## Limitations

- Only 30 of 36 parsed skills are stored. The remaining six are reported in the review panel rather than silently dropped.
- Parsed projects and achievements are not mapped to the six profile sections requested here.
- Scale was not measured with `EXPLAIN (ANALYZE, BUFFERS)` on 1M seeded rows. New indexes were added for the read paths, but the scale claim remains unmeasured.
- The dev upload UI continued to show `Checking for viruses…` after the successful repeat upload; this did not affect profile data or idempotency.
- Browser verification was automated DOM/text and screenshot capture, not a human visual review.
- No docs connector was available when this report was prepared; it was written directly to the repository.
