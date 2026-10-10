# Evidence

## m2-3-12 - gate walk + sign-off (2026-10-10)

- Sign-off note: `docs/ms02/m2-3-12-gate-signoff.md`.
- `m2-3-12/gate-walk-20261010.json` - live backend walk, 14/14 (health,
  register -> OTP -> verify, wrong OTP 401 + attemptsRemaining, login cookies,
  /me + refresh with cookie only, logout clears, revoked cookie 401, 409
  duplicate, pending_approval login refused).
- Real CPaaS email with the `first_name` merge var: 201 EM_104 to
  keralajewellersadmin@gmail.com (see sign-off note section 6).

## m2-3-07 - CI red proof (2026-10-10)

Proves the GitHub Actions pipeline turns red on a failing test.

- Run: https://github.com/Indian-Innovators-Hub/IIHub_Project/actions/runs/38036383316
- Trigger: PR #7, branch `ci/m2-3-07-red-proof` (one deliberate failing spec),
  base `milestone-2`. PR closed unmerged, branch deleted right after capture.
- Result: **Backend CI = failure** (step `Run Test Suites`), Frontend CI = success.
- Baseline on `milestone-2`: 238 tests passed. This run: `1 failed, 238 passed`.
- `run-summary.json` - run + job conclusions.
- `backend-ci-test-failure-excerpt.txt` - failing test output.

## m2-3-10 - frontend signup / login / OTP + responsive evidence (2026-10-10)

Manual E2E + responsive screenshots. `results.json` holds the 15/15 check list
(2026-10-10T07:48Z run): responsive shots, verified banner, pending-approval
notice, signup -> OTP -> verified -> login redirect, `iihub_at`/`iihub_rt`
HttpOnly cookies, college_admin registration -> `pending_approval`, and login
refused while pending approval.

- `landing-{375,768,1920}.png` - full-page responsive screenshots.
- `header-375.png` / `header-375-scrolled.png` - sticky header with the
  scrollable section chip-nav at 375px (judged sufficient; no hamburger added).
- `mobile-nav-platform-375.png` - chip-nav "Platform" jumps to its section
  (scrollY 4806).
- `signup-375.png` / `signup-filled-375.png` - signup form states.
- `otp-screen-375.png` - OTP entry.
- `login-verified-375.png` / `after-verify-verified-banner-375.png` -
  `/login?verified=1` banner.
- `login-pending-approval-375.png` / `admin-after-verify-pending-375.png` -
  `/login?pending_approval=1` notice.
- `admin-login-refused-375.png` - login stays refused while `pending_approval`.
