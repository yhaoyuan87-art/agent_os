# Architecture

## Overview

Agent OS is a local Next.js application that coordinates project execution around a single agent. The app uses:

- Next.js 16 App Router for pages, route handlers, and server actions.
- React Server Components for most UI data loading.
- Prisma with SQLite for project metadata and execution history.
- Markdown files on disk for project brain documents.
- Local filesystem and shell access for workspace inspection, evals, git diffs, and GitHub publishing.

The central concept is `Project`. A project points to an optional local `repoPath` and optional `githubRepoUrl`. All other modules hang off that project:

- Brain documents describe intent and decisions.
- Tasks define what should be executed.
- Eval results determine whether the agent gate is open.
- Tool runs record integration health and GitHub publish attempts.
- Agent runs record provider execution, logs, and diffs.

## System Boundaries

- Browser UI: project dashboard pages under `/projects`.
- JSON API: route handlers under `/api/projects`.
- Service layer: domain logic under `src/lib`.
- Database: SQLite via Prisma models in `prisma/schema.prisma`.
- Project workspace: local repository path configured per project.
- Runtime fallback workspace: `.agent-os/projects/<projectId>` when a project has no valid repo path for Brain or Task documents.
- External services: GitHub REST API for repository metadata and pull request creation.
- Local tools: git, package managers, language toolchains, and Codex CLI when configured.

Security boundaries:

- GitHub tokens are read from `GITHUB_TOKEN` or `GH_TOKEN`.
- Tokens are not stored in SQLite.
- GitHub publish logs redact authorization headers.
- Write-mode agent execution requires a selected task and explicit confirmation.
- GitHub publish requires explicit confirmation before branch, commit, push, and PR creation.

## Data Model

- `Project`
  - Root entity.
  - Stores name, slug, description, local repo path, GitHub URL, brain root, agent root, and status.
- `BrainDocument`
  - Indexes Markdown files by project, type, path, and version.
  - Actual content lives on disk.
- `Task`
  - Stores title, description, status, priority, source, and completion time.
  - Status changes are tracked through `TaskHistory`.
- `EvalResult`
  - Stores lint, typecheck, unit test, and build results.
  - Each result can optionally attach to a task.
- `AgentRun`
  - Stores provider, mode, status, command, log, diff summary, full diff, and errors.
- `ToolRun`
  - Stores filesystem, terminal, GitHub health checks, and GitHub publish workflow output.

The database records indexes and execution evidence. The repository and Markdown files remain the source of truth for project code and long-form project knowledge.

## Execution Flow

1. Project setup
   - User creates a project.
   - Optional `repoPath` links Agent OS to a local repository.
   - Optional `githubRepoUrl` links GitHub operations to a remote repository.

2. Brain initialization
   - The Brain page calls `initializeBrain`.
   - Core Markdown documents are created if missing.
   - `BrainDocument` rows index the files.

3. Task management
   - User creates or updates tasks.
   - Task service writes `.agent/current-task.md`, `.agent/sprint.md`, `.agent/done-checklist.md`, and `.agent/eval-checklist.md`.

4. Eval gate
   - Eval service detects supported project targets.
   - It runs lint, typecheck, unit test, and build commands when available.
   - Latest results are summarized by `getEvalGate`.
   - Agent execution is blocked unless required checks pass or partial results are explicitly allowed.

5. Tool health
   - Filesystem adapter checks workspace access and Agent OS folders.
   - Terminal adapter checks git availability and repository status.
   - GitHub adapter checks token state, repository URL, remote, and GitHub API metadata.

6. Agent run
   - Agent service selects an active task or uses the selected task.
   - Eval gate is checked.
   - Dry run records context and git diff state.
   - Codex read-only mode runs a connectivity and inspection prompt.
   - Codex write mode requires a selected task and explicit confirmation.
   - Logs, diff summary, and full diff are stored in `AgentRun`.

7. GitHub publish
   - User confirms publish from the Tools page or API.
   - Service validates workspace, token, repository, and branch name.
   - It creates or checks out a branch.
   - It stages all local changes and commits them.
   - It pushes the branch to GitHub using the environment token.
   - It creates a pull request through GitHub REST API.
   - The full workflow output is stored as a GitHub `ToolRun`.
