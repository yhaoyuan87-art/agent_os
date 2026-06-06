# Backlog

## Ideas

- Project overview dashboard with current task, gate state, latest run, latest PR, and tool health.
- Timeline view combining task history, eval results, tool runs, agent runs, and GitHub publish events.
- Agent run detail page with collapsible log, command output, diff summary, and full diff.
- Eval result detail page with adapter target information and command duration breakdown.
- GitHub publish dry run that previews branch, status, staged files, and PR payload without pushing.
- Reuse existing PR when publishing the same branch again.
- Detect GitHub token scopes and show whether contents write and pull requests write are available.
- Add Browser adapter for local web app checks and screenshots.
- Add setup wizard for new projects.
- Add import from existing repo: detect package manager, scripts, GitHub remote, and existing brain files.
- Add ADR listing filters by status.
- Add task templates for bug fix, feature, refactor, documentation, and release.
- Add project health score based on docs, active task, eval gate, tools, and recent agent run.

## Candidates

- Write service tests for `syncTaskDocuments`.
- Write service tests for `resolveBrainPath` path escape protection.
- Write service tests for `getEvalGate`.
- Write service tests for GitHub branch name normalization and publish confirmation blocking.
- Add error boundaries and not-found pages for project subroutes.
- Add loading states for slow eval, tool, and agent routes.
- Add `typecheck` script to `package.json` so eval can run explicit type checks instead of relying only on build.
- Add structured constants for project statuses instead of raw strings in forms.
- Add confirmation UI for project deletion.
- Improve Tools page density and separate health checks from publish actions.
- Add API docs for `/api/projects`.
- Update README with full Agent OS local setup.
- Add `prisma db push` or migration setup notes.
- Add environment variable reference for `DATABASE_URL`, `GITHUB_TOKEN`, `GH_TOKEN`, `CODEX_CLI_PATH`, and `CODEX_CLI_MODEL`.

## Deferred

- Multi-user accounts.
- Role-based permissions.
- Hosted SaaS deployment.
- Automatic PR merge.
- Automatic issue creation for every task.
- Full secret management UI.
- Cross-machine distributed agent execution.
- Non-GitHub forge support such as GitLab or Bitbucket.
- Visual workflow builder.
- Plugin marketplace.
