# emails

A person's email addresses and the verified work-email tick.

Any valid email may sign up. A person gets the small verified tick
(`users.verification_badge`, sent to clients as `verified`) once they have
proved they own an email on a work domain: a domain that is not a free mailbox
provider (gmail.com, yahoo.com...) and not a disposable inbox. The tick is a
display mark only; it changes no credit, post type or right.

## What is inside

| Name | What it is |
|---|---|
| `email-domains.ts` | The one rule: normalising a domain (lower-case, punycode) and deciding whether it is a work domain, matching the free list on label boundaries (`mail.gmail.com` is free, `fakegmail.com` is not). |
| `email-domains.spec.ts` | Tests for that rule. |
| `email-domain-list.service.ts` | `EmailDomainListService`: the free and disposable domains from the `free_email_domains` table, cached for a minute; its fingerprint tells the worker when the list changed. |
| `domain-verification.service.ts` | `DomainVerificationService`: `evaluate()` recomputes one person's tick from their proved emails and audits a grant or loss; `reconcile()` re-checks everyone whose tick may be wrong (release backfill and list changes). |
| `domain-verification.worker.ts` | `DomainVerificationWorker` (worker role only): reconciles when the list fingerprint changes, and deletes secondary addresses never verified after 7 days. |
| `user-emails.service.ts` | `UserEmailsService`: Settings -> Emails - add a secondary address, send or resend its code, verify it, make it the sign-in email, remove it. |
| `email-ownership.ts` | Whether an address already belongs to another account (sign-in email or proved secondary). |
| `emails.module.ts` | `EmailsModule`, imported by sign-up (`AuthModule`) and Settings (`AccountModule`). |

## Data and retention

- `user_emails`: one row per address; the primary row mirrors `users.email`
  (database trigger). Rows live with the account; unverified secondary rows
  are purged after 7 days; account deletion removes every row.
- `free_email_domains`: edit with SQL (`INSERT ... VALUES ('example.com', 'free')`);
  the worker re-checks every affected tick within five minutes.

_Keep this file current when you add, move or remove files here._
