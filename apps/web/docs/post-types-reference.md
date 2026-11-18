# IIHUB Post Types — Field Reference

Generated from `apps/web/src/lib/posts/post-schema.ts` — the single source of truth the create form renders.
For every type: each input field, its kind (text / textarea / number / date / url / select / choice),
whether it is required, and the canonical enum options for every dropdown.

Shared across all types (drawn by the create form itself): **Title** (text, required), **Description**
(textarea, the post body), **Tags** (comma separated), and the optional **Code & Document Hub** links
(document PDF, GitHub repository, Google Drive folder, demo video).

## STEM academic track — `ug_stem_project`

> A capstone, robotics or hardware build by an undergraduate team.

Domain: `academic_research` · Title label: “Project Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| College / institution | `institution` | text | yes | — |
| Domain / subject area | `domain` | text | yes | — |
| Faculty mentor | `mentor` | text | yes | — |
| Team members | `teamMembers` | text | no | — |
| Project status | `projectStatus` | select | yes | Concept · Prototype · Lab validated · Field tested |
| IP protection status | `ip` | choice | yes | Open source · Ready for patent · Patented |
| Repository / schematics link | `repo` | url | no | — |

## Postgraduate research track — `pg_project`

> Advanced engineering, simulation models or specialised hardware testing.

Domain: `academic_research` · Title label: “Project Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| University / institution | `institution` | text | yes | — |
| Specialisation | `specialisation` | text | yes | — |
| Thesis guide | `guide` | text | yes | — |
| Team members | `teamMembers` | text | no | — |
| Stage | `projectStatus` | select | yes | Literature review · Simulation · Prototype · Results ready |
| Benchmarks / results link | `results` | url | no | — |

## Thesis registry — `thesis`

> A master’s or doctoral dissertation with a verified defence.

Domain: `academic_research` · Title label: “Thesis Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| University | `university` | text | yes | — |
| Degree | `degree` | select | yes | Master’s · Doctoral (PhD) |
| Supervisor | `supervisor` | text | yes | — |
| Defence date (viva voce) | `defenceDate` | date | yes | — |
| Field of study | `field` | text | no | — |
| DOI / archive link | `archive` | url | yes | — |

## Publication record — `research_paper`

> A journal paper, conference preprint or reproducible study.

Domain: `academic_research` · Title label: “Paper Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Publication venue | `venue` | text | yes | — |
| Publication status | `publication` | select | yes | Preprint · Under review · Accepted · Published |
| Co-authors | `coauthors` | text | yes | — |
| Research area | `area` | text | no | — |
| DOI / paper link | `doi` | url | no | — |

## Startup concept — `startup_idea`

> An early idea looking for co-founders and first validation.

Domain: `ventures_innovation` · Title label: “Startup Idea Title” · Body carried by: `problem`

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Stage | `stage` | select | yes | Idea · Canvas · Proof-of-concept wireframe |
| Looking for | `lookingFor` | select | yes | Tech lead · Design lead · Operations lead · Domain mentor · Funding |
| Problem statement | `problem` | textarea | yes | — |
| Target market | `market` | text | yes | — |
| Location | `location` | text | no | — |

## Incorporated venture — `startup_venture`

> A registered or incubated startup ready for pilots and partners.

Domain: `ventures_innovation` · Title label: “Venture Name”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Product stage | `productStage` | select | yes | Alpha · Pilot · Commercial |
| Funding stage | `funding` | select | no | Bootstrapped · Pre-seed · Seed · Series A or later |
| Team size | `team` | number | yes | — |
| Location | `location` | text | yes | — |
| Incubator / host | `incubator` | text | no | — |
| Pitch deck link | `deck` | url | no | — |

## Industry problem brief — `problem_statement`

> An open industry or societal challenge for student teams to solve.

Domain: `ventures_innovation` · Title label: “Problem Statement Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Industry sponsor | `sponsor` | text | yes | — |
| Domain | `domain` | text | no | — |
| Technical constraints | `constraints` | textarea | yes | — |
| Evaluation criteria | `criteria` | textarea | yes | — |
| Commercial bounty | `bounty` | text | no | — |
| Submission deadline | `deadline` | date | no | — |

## Venture & innovation event — `event`

> A demo day, pitch fest, summit, workshop or networking meetup in the innovation ecosystem.

Domain: `ventures_innovation` · Title label: “Event Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Organising college / body | `organiser` | text | yes | — |
| Event type | `eventType` | select | yes | Demo Day, Pitch Event, Summit / Conference, Workshop, Networking Meetup, Investor Meetup |
| Starts | `startDate` | date | yes | — |
| Ends | `endDate` | date | no | — |
| Mode | `mode` | select | yes | On-site, Online, Hybrid |
| Venue / city | `venue` | text | no | — |
| Agenda | `agenda` | textarea | yes | — |
| Speakers / guests | `speakers` | text | no | — |
| Entry fee | `entryFee` | text | no | — |
| Seats | `seats` | number | no | — |
| Register by | `registerBy` | date | no | — |
| Registration link | `registerLink` | url | yes | — |

## Paid internship — `internship_opening`

> A paid summer or winter internship. Unpaid internships are not allowed.

Domain: `talent_opportunities` · Title label: “Internship Role”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Company | `company` | text | yes | — |
| Duration | `duration` | select | yes | 2 months · 3 months · 4 months · 5 months · 6 months |
| Monthly stipend | `stipend` | number | yes | — |
| Work mode | `workMode` | select | yes | On-site · Hybrid · Remote |
| Location | `location` | text | no | — |
| Required skills | `skills` | text | yes | — |
| Apply by | `applyBy` | date | no | — |
| Application link | `applyLink` | url | no | — |

## Full-time role — `job_opening`

> A permanent role for graduates and early-career engineers.

Domain: `talent_opportunities` · Title label: “Job Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Company | `company` | text | yes | — |
| Department / team | `department` | text | yes | — |
| Experience | `experience` | select | yes | Fresher (0–1 year) · 1–3 years · 3–5 years · 5+ years |
| Employment type | `employment` | select | yes | Full-time · Part-time · Contract |
| Work mode | `workMode` | select | yes | On-site · Hybrid · Remote |
| Salary range per year | `salary` | text | no | — |
| Location | `location` | text | no | — |
| Apply by | `applyBy` | date | no | — |
| Application link | `applyLink` | url | no | — |

## Technical gig — `freelance_gig`

> A short, paid piece of technical work with clear deliverables.

Domain: `talent_opportunities` · Title label: “Freelance Gig Title” · Body carried by: `scope`

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Scope of work | `scope` | textarea | yes | — |
| Deliverables | `deliverables` | text | yes | — |
| Budget | `budget` | number | yes | — |
| Timeline | `timeline` | select | yes | Under 1 week · 1–2 weeks · 2–4 weeks · 1–2 months · 2+ months |
| Payment terms | `paymentTerms` | select | no | Milestone based · On delivery · Hourly |
| Skills needed | `skills` | text | no | — |
| Apply by | `applyBy` | date | no | — |
| Application link | `applyLink` | url | no | — |

## Mentor advisory — `mentor_opportunity`

> Time and guidance from an industry or academic mentor.

Domain: `talent_opportunities` · Title label: “Mentorship Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Domain expertise | `expertise` | text | yes | — |
| Availability | `availability` | select | yes | Weekly (45 min) · Bi-weekly (45 min) · Monthly (60 min) · On request |
| Mode | `mode` | select | yes | Online · In person · Online or in person |
| Mentees at a time | `cohort` | number | no | — |
| Experience | `experience` | text | no | — |
| Booking or contact link | `applyLink` | url | no | — |

## National hackathon — `hackathon`

> A build sprint hosted by a college or organisation.

Domain: `ecosystem_enablement` · Title label: “Hackathon Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Organising college / body | `organiser` | text | yes | — |
| Starts | `startDate` | date | yes | — |
| Ends | `endDate` | date | yes | — |
| Mode | `mode` | select | yes | On-site · Online · Hybrid |
| Venue / city | `venue` | text | no | — |
| Tracks | `tracks` | text | yes | — |
| Team size | `teamSize` | text | no | — |
| Prize pool | `prize` | text | no | — |
| Register by | `registerBy` | date | no | — |
| Registration link | `registerLink` | url | yes | — |

## Grand competition — `challenge_competition`

> A staged competition hosted by a government body or consortium.

Domain: `ecosystem_enablement` · Title label: “Competition Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Host body | `host` | text | yes | — |
| Reward pool | `reward` | text | yes | — |
| Stage 1 deadline | `stage1` | date | yes | — |
| Final / result date | `finalDate` | date | no | — |
| Who can enter | `eligibility` | text | no | — |
| Problem briefs link | `briefs` | url | no | — |
| Registration link | `registerLink` | url | no | — |

## Funding call — `funding_opportunity`

> A grant, fellowship or seed programme for student and MSME founders.

Domain: `ecosystem_enablement` · Title label: “Funding Program Title”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Disbursing entity | `entity` | text | yes | — |
| Funding type | `fundingType` | select | yes | Grant · Fellowship · Seed equity · Loan |
| Grant size | `grantSize` | text | yes | — |
| Application deadline | `deadline` | date | yes | — |
| Eligibility | `eligibility` | text | yes | — |
| Application link | `applyLink` | url | no | — |

## Shared lab slot — `lab_resource`

> Equipment time in a college or central facility.

Domain: `ecosystem_enablement` · Title label: “Lab / Resource Name”

| Field | Key | Kind | Required | Options |
| --- | --- | --- | --- | --- |
| Hosting institute | `institute` | text | yes | — |
| Equipment | `equipment` | text | yes | — |
| Booking terms | `booking` | select | yes | Operator-assisted · Self-service |
| Slot fee | `fee` | text | no | — |
| Location | `location` | text | no | — |
| Availability | `availability` | text | no | — |
| Booking link | `bookLink` | url | no | — |
