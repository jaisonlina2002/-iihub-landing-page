# India data-protection and privacy baseline for I2HUB

Status: **research summary, 2026-11-07. This is engineering guidance, not legal advice.**
Have counsel confirm it before launch. The secondary sources used below disagree on some
rule numbers and dates, so every row marked "verify" must be checked against the official
Gazette text.

Why this exists: until now features were built without a legal review. From now on every
feature is checked against this page before it is built (see "Rules for every feature").

## 1. The laws that apply

| Law | What it covers for us | When it bites |
|---|---|---|
| **Digital Personal Data Protection Act, 2023 (DPDP Act)** | Consent, notice, children, security, breach, retention and erasure, people's rights, grievance, cross-border | Passed 2023; main duties start with the Rules' 18-month tranche |
| **DPDP Rules, 2025** | How the Act works in practice: notice contents, consent managers, children, security, breach reporting, rights timelines | Notified 13-14 Nov 2025. Rules 1, 2 and 17-21 at once; rule 4 (consent managers) after 12 months (about Nov 2026); rules 3, 5-16, 22, 23 after 18 months (about **13 May 2027**) |
| **IT Act 2000, s.43A, and the SPDI Rules 2011** | The older "reasonable security practices" duty for sensitive personal data | Stays until the DPDP provisions replace it (Act s.44), about May 2027 |
| **IT (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021** | Duties of a social platform: grievance officer, complaint timelines. At **5 million registered users** a platform becomes a *significant social media intermediary* | We are a social platform; the 10M-user target is above the threshold |

Building to the 2027 standard now is cheaper than retrofitting, and it is what the
10M-user target needs anyway.

## 2. What the law asks, and where we stand

"Status" is what exists in the code today. Items marked **GAP** need a decision or work.

| # | Duty (source) | What it means | Status | Action |
|---|---|---|---|---|
| 1 | **Consent** (Act s.6): free, specific, informed, unconditional, unambiguous, by a clear affirmative act. No "legitimate interest" catch-all. | Each optional use of data needs its own opt-in; nothing pre-ticked | Sign-up stores `consent_at` and `terms_version`. Email digest and custom alerts are **off by default** | Keep every new optional use off by default and separately switchable |
| 2 | **Notice** (s.5, Rule 3): standalone, plain language, itemised list of the data, the purpose of each, and a link to withdraw consent, use rights, and complain to the Board | A person must see what we collect and why, before they agree | Terms and Privacy pages exist | **GAP:** no itemised, per-purpose notice, and no Board or grievance information on the Privacy page |
| 3 | **Withdraw consent as easily as giving it** (s.6, Rule 3) | One click, no hunting | Every notification setting is one switch and saves at once | When digest email is built: a one-click unsubscribe link in every email |
| 4 | **Purpose limitation and minimisation** (s.5-6) | Use data only for the purpose agreed; collect only what is needed | Custom alerts read only public post data and the author's **public** profile | Keep it this way (see section 4) |
| 5 | **Children under 18** (s.9, Rule 10): verifiable parental consent; **no tracking, behavioural monitoring or targeted advertising of children** (limited exemptions in the Rules) | We must know who is under 18 | **GAP:** no age or date of birth is collected at all | Decide an age-assurance step at sign-up; until then, exclude people from profile-based matching where age is unknown (decision needed) |
| 6 | **Reasonable security safeguards** (s.8(5); Rules list encryption, masking or tokenisation, access control, **logs kept at least one year**) | Protect data; keep processing logs | HTTPS and HSTS baseline, hashed passwords, `audit_log` (append-only) | Verify log retention is at least one year on staging and production |
| 7 | **Breach intimation** (s.8(6), Rule 7): tell the Board and each affected person without delay; detailed report to the Board within **72 hours** | A rehearsed response | **GAP:** no incident runbook | Write the runbook and name an owner |
| 8 | **Retention and erasure** (s.8(7)): delete data when the purpose is served or consent is withdrawn, unless a law requires keeping it | Nothing kept forever by default | Notifications are deleted after 60 days. Custom alerts are deleted with the account. Page links (`org_affiliations`) are deleted on unlink, admin removal or account deletion; admin removals (`affiliation_removals`) are kept while the page exists and deleted with the account. Institution associations (`institution_associations`) are kept while open; a rejected or withdrawn one is deleted 12 months after it closed (sweep every 6 hours); all of a person's associations go with their account, and all of an institution's with the institution | **GAP:** account deletion is "not available yet" in Settings; build it |
| 9 | **People's rights** (s.11-14, Rule 14): access, correction, erasure, grievance, nominate someone; answer within a set period (sources say up to 90 days) | A request channel and a deadline | Profile editing and export exist | **GAP:** no formal request flow or tracker |
| 10 | **Grievance redress** (s.8(10); IT Rules 2021): publish a contact; for a significant social media intermediary, a resident grievance officer (acknowledge in **24 hours**, resolve in **15 days**), a chief compliance officer, a nodal contact, and a monthly compliance report | Named people in India | **GAP:** none published | Appoint and publish before reaching 5M users |
| 11 | **Significant Data Fiduciary** (s.10): the government may notify large or sensitive processors; extra duties include a data protection officer based in India, an independent audit, and periodic impact assessments | At 10M users we are a likely candidate | Not started | Plan a DPO and an impact assessment (verify the criteria) |
| 12 | **Cross-border transfer** (s.16): allowed unless a country is on a government negative list (none notified as of the sources); stricter sector laws still apply | Know where data goes | Hosting and email or SMS vendors are not yet mapped | Record every processor and its country |
| 13 | **Processors** (s.8(2)): only under a contract that binds them to the same duties | Contracts with email, SMS and hosting vendors | Not reviewed | Put contracts in place before sending real email |
| 14 | **Penalties** (Act schedule): sources quote up to about ₹250 crore for failing to keep reasonable security safeguards, and large sums for breach-reporting and children's-data failures | | | Verify the amounts |

## 3. Rules for every feature (a checklist, applied hereafter)

Before building a feature that touches personal data, answer these in the pull request:

1. **What personal data does it read or store, and why?** Collect only what the feature needs.
2. **Is there consent?** Optional uses are off until the person switches them on, each on its own.
3. **Can the person withdraw in one step**, from the same place they agreed?
4. **Is another person's data used?** Use only what they have made public, and never data from a private profile.
5. **Could a child be affected?** No tracking, no behavioural profiling, no targeted advertising. Until age is known, do not profile.
6. **How long is it kept, and how is it deleted?** Every table gets a retention rule, and account deletion must reach it.
7. **Who else receives it?** Any email, SMS or analytics vendor is a processor, with a contract.
8. **Is it logged?** Consent changes and other state changes write an audit row (no personal data in the log text).
9. **Does the screen explain it in plain words?** A short notice at the point of choice.

## 4. Applied to the Sprint 6 features

| Feature | How it meets the baseline | Open decision |
|---|---|---|
| **Notification settings** | Every switch is its own choice, saves at once, and changes are audited (`notification_pref_change`) as a record of consent | Add a short notice and a link to the Privacy page on the card |
| **Email digest** (not yet sending) | Off by default, a chosen hour, up to 5 alerts per person | When built: one-click unsubscribe in every email, send only to a verified address, contract with the email provider |
| **Custom alerts** | Match only on the post and the author's **public** profile (school, organisation, city, personas, skills); a private profile never matches; limit of 5 alerts per person, any of which may also email (S6-A; alerts made under the old limit of 10 are kept) | Should an author be able to switch off "let alerts use my profile"? (recommended). Exclude people whose age is unknown (see row 5) |
| **Connections and follows** | Requests are consented to by the other person; blocking hides both ways; blocked people are listed and can be unblocked; only individual accounts follow organisations | None |
| **People you may know** | Profiles people, so it is **adults only in both directions**: nobody under 18, or with an unknown age, gets suggestions or is suggested; only public profiles that have not switched it off; nobody blocked, connected or pending; the reason is shown (same college, organisation, mutual connections, city); kept 10 minutes | Shared department is in the baseline but the profile has no department yet |
| **Notifications** | Deleted after 60 days; person's name and picture shown are already public | None |

## 5. Sources

- [DPDP Rules, 2025 notified (PIB)](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf)
- [Government notifies DPDP Rules (PIB press release)](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190014&reg=3&lang=2)
- [Transforming data privacy: DPDP Act and Rules (EY)](https://www.ey.com/en_in/insights/cybersecurity/transforming-data-privacy-digital-personal-data-protection-rules-2025)
- [Complete guide to the DPDP Rules, 2025 (SCC Online)](https://www.scconline.com/blog/post/2025/11/14/meity-notified-digital-personal-data-protection-rules-2025/)
- [DPDP Act, section 9, children (dpdpa.com)](https://dpdpa.com/dpdpa2023/chapter-2/section9.html)
- [Prohibition of behavioural tracking and targeted advertising for children (CyberPeace)](https://cyberpeace.org/resources/blogs/prohibition-of-behavioral-tracking-and-targeted-advertising-for-children-under-the-dpdp-act-2023)
- [DPDP Act, section 6, consent (dpdpa.com)](https://www.dpdpa.com/dpdpa2023/chapter-2/section6.html)
- [DPDP Rules, rule 3, notice (dpdpa.com)](https://www.dpdpa.com/dpdparules/rule3.html)
- [DPDP Rules, rule 14, rights of data principals](https://dpdp.myndsolution.com/wiki/rules/rule-14-rights-of-data-principals/)
- [Draft DPDP Rules, 2025: highlights on breach and security (Mondaq)](https://www.mondaq.com/india/privacy-protection/1707558/digital-personal-data-protection-rules-2025-highlights)
- [Cross-border transfers under the DPDP Act (K S Kasiva)](https://ksandk.com/data-protection-and-data-privacy/cross-border-data-transfers-dpdp-act-india/)
- [Intermediaries and Digital Media Rules 2021 (Mondaq)](https://www.mondaq.com/india/social-media/1044060/intermediaries-and-digital-media-rules-2021)
- [IT Rules 2021: grievance officers and compliance officers (iPleaders)](https://blog.ipleaders.in/information-technology-guidelines-intermediaries-digital-media-ethics-code-rules-2021/)
- [Email marketing and the DPDP Act, 2023 (TTA)](https://tta.in/annual-maintenance-email-marketing-india/)
