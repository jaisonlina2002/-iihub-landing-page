# app

The pages. Each folder is a URL (Next.js App Router): the folder name is the path.

## What is inside

| Name | What it is |
|---|---|
| `account/` | Page /account: the signed-in person's account details. |
| `api/` | Server routes of the website itself (not the backend API), for example its own health check. |
| `applications/` | Page /applications: the applications a person has sent. |
| `company/` | Page /company/<slug>: an organisation's public page. |
| `create/` | Page /create: writing a new post. |
| `document-requests/` | Page /document-requests: requests to see protected documents, sent and received. |
| `feed/` | Page /feed: the home feed after sign-in. |
| `forgot-password/` | Page /forgot-password: asking for a password reset code. |
| `google/` | Pages for Google sign-in (confirming the account after Google sends the person back). |
| `institution/` | Page /institution/<slug>: an institution's public page. |
| `institutions/` | Page /institutions: the person's own institution links (My institutions). |
| `invite/` | Page /invite/<token>: accepting an invitation to join an organisation. |
| `login/` | Page /login: sign-in for people. |
| `network/` | Page /network: connections, invitations and suggestions. |
| `notifications/` | Page /notifications: all notifications. |
| `org/` | Pages under /org: the organisation and institution workspace (sign-up, dashboard, people, posts, settings, verification). |
| `otp/` | Page /otp: entering a one-time code. |
| `post/` | Page /post/<id>: one post on its own page. |
| `privacy/` | Page /privacy: the privacy notice. |
| `profile/` | Page /profile/<username>: a person's profile. |
| `profile-setup/` | Page /profile-setup: the step-by-step profile set-up after sign-up, and the form parts it shares with the profile editor. |
| `reset-password/` | Page /reset-password: choosing a new password. |
| `search/` | Page /search: search results. |
| `settings/` | Page /settings: account, sign-in and security, privacy and notification settings. |
| `signup/` | Page /signup: creating a personal account. |
| `terms/` | Page /terms: the terms of use. |
| `unsubscribe/` | Page /unsubscribe: the one-click unsubscribe link from emails. |
| `wallet/` | Page /wallet: credit balance and history. |
| `welcome/` | Page /welcome: the first screen after sign-up. |
| `apple-icon.png` | App icon for Apple devices. |
| `error.tsx` | The page shown when something on a page fails. |
| `favicon.ico` | Browser tab icon (older browsers). |
| `global-error.tsx` | The page shown when the whole app fails to render. |
| `globals.css` | Global styles and the design tokens (colours, fonts) used by Tailwind. |
| `icon.png` | Browser tab icon. |
| `layout.tsx` | The layout around the pages in this folder. |
| `not-found.tsx` | The 404 page. |
| `page.tsx` | The home page shows the full name on its own, without the "| I2HUB" suffix. |
| `robots.ts` | Exports `robots` |
| `sitemap.ts` | Exports `sitemap` |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
