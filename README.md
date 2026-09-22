## Git Workflow

### Branching Strategy
- `main` — Production-ready code
- `development` — Integration branch
- `feature/*` — New features (e.g., `feature/sprint-1-login`)
- `bugfix/*` — Bug fixes (e.g., `bugfix/sprint-1-auth-error`)
- `hotfix/*` — Production fixes

### Branch Naming
- `feature/sprint-{N}-{description}`
- `bugfix/sprint-{N}-{description}`
- `hotfix/{description}`

### Commit Convention
Type(Scope): Description

| Type | Use |
|------|-----|
| feat | New feature |
| fix | Bug fix |
| docs | Documentation |
| style | Formatting |
| refactor | Code restructuring |
| test | Adding tests |
| chore | Maintenance |

### Pull Requests
- Require 1 approval
- CI checks must pass
- Squash merge for features
- Merge commit for hotfixes