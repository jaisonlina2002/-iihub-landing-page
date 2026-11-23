# rbac

Roles and permission checks (who may do what), including platform-admin sign-in.

## What is inside

| Name | What it is |
|---|---|
| `platform-admin-auth.service.ts` | Logic for platform admin auth. `PlatformAdminAuthService`: `issueAccessToken()`, `verify()` |
| `rbac.constants.ts` | Permission layer constants. |
| `rbac.decorators.ts` | Decorators used on controllers. |
| `rbac.guard.ts` | Checks each request before it reaches the handler. |
| `rbac.service.ts` | Logic for rbac. `RbacService`: `loadAccount()`, `findActiveOrgAdmin()`, `findActiveInstitutionAdmin()`, `findActiveOrgMembership()`, `findActiveInstitutionMembership()` |
| `rbac.types.ts` | TypeScript types. Exports `AccountType`, `AccountContext`, `AuthorizationScope`, `PlatformAdminPrincipal`, `AuthorizedRequest` |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
