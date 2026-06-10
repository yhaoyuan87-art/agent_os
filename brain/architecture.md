# AgentOS Architecture

## Overview

AgentOS is a local-first Next.js 16 application that coordinates product planning, task execution, verification, self-repair, runtime preview, and GitHub publishing for local projects. The system centers on a `Project` record, a local workspace, and a set of evidence-producing services.

Core stack:

- Next.js 16 App Router for pages, route handlers, and server actions.
- React Server Components for server-loaded project pages.
- Client polling components for run status, logs, runtime controls, and dashboards.
- Prisma with SQLite for project metadata and execution history.
- Markdown files on disk for Brain documents and task handoff files.
- Git, local language tools, GitHub REST API, and Codex CLI for execution.

## System Boundaries

- Web UI: `/projects`, `/projects/new`, and project subroutes for Brain, Tasks, Agent, Tools, Eval, Repair, Startup, and runtime controls.
- JSON API: route handlers under `/api/projects`.
- Service layer: domain logic under `src/lib`.
- Database: SQLite via Prisma.
- Project workspace: `Project.repoPath`, usually under `F:\` for new projects.
- Runtime workspace fallback: `.agent-os/projects/<projectId>` when a project lacks a valid local repo path.
- External services: GitHub REST API, invoked only when a token is available from `GITHUB_TOKEN` or `GH_TOKEN`.
- Local tools: git, package managers, language toolchains, Docker, and Codex CLI when configured.

## Data Model

- `Project`
  - Stores name, slug, description, local repo path, GitHub URL, brain root, agent root, status, and timestamps.
- `BrainDocument`
  - Indexes PRD, architecture, roadmap, and backlog Markdown files by project.
- `Task`
  - Stores title, description, status, priority, source, and completion time.
- `TaskHistory`
  - Records status transitions and notes, including auto-repair reasons.
- `EvalResult`
  - Stores lint, typecheck, unit test, build, smoke, and runtime validation results.
- `AgentRun`
  - Stores provider, mode, status, command, log, final message, diff summary, full diff, duration, and token estimates.
- `ToolRun`
  - Stores filesystem, terminal, GitHub health checks, GitHub publish attempts, and runtime/tool outputs.

## Project Creation

New project creation performs the following:

1. Normalize name and slug.
2. Create a local folder under the configured parent directory, defaulting to `F:\`.
3. Create a public GitHub repository when GitHub authorization is available and requested.
4. Initialize git, set `main`, add remote, write a bootstrap README, commit, and push.
5. Store the project description as PM startup intake so the user does not type it twice.
6. Clear stale startup intake state when a deleted/recreated project reuses the same slug.

Project deletion removes the database record, deletes AgentOS-created local workspaces, clears startup/PM state, and deletes the corresponding GitHub repository when token authorization is available.

## Product Startup

The Startup flow distinguishes new versus existing product mode:

- New product mode is selected for Web-created projects or empty folders.
- Existing product mode is selected when a non-empty repository, existing Brain files, README, package metadata, source files, or remote state are detected.

PM/architect work is driven by Codex CLI. The prompt requires demand-specific follow-up questions, pressure testing, technology stack recommendations, and refusal to generate Brain documents until intent is clear. Existing Brain files are included as context and merged semantically instead of being overwritten by a narrow new request.

Startup generation produces:

- `brain/prd.md`
- `brain/architecture.md`
- `brain/roadmap.md`
- `brain/backlog.md`
- A first executable task batch marked with `PRODUCT_STARTUP_BATCH_1`.

## Batch Execution

Startup batch execution:

1. Creates or reuses a stable batch branch: `agent-os/<project-slug>-batch-<n>`.
2. Selects only runnable TODO tasks in the current startup batch.
3. Runs each task through Codex write mode with a selected task and explicit write confirmation.
4. Runs incremental Eval after each task.
5. Marks completed tasks DONE only after execution and Eval pass.
6. Runs final Eval after the batch.
7. Runs pre-publish project review.
8. Creates one draft PR only when Eval and review pass.

Failures from Agent, Eval, or review are treated as real defects. The batch creates an `AUTO_REPAIR` task, runs Codex write mode, evaluates the repair, and retries the original task. Each original task may attempt up to 3 auto-repairs before becoming BLOCKED.

## Agent Execution

Agent execution uses Codex CLI through stdin for long prompts, avoiding command-line length limits. Write-mode execution requires:

- selected task,
- write confirmation,
- eval gate pass or explicit bypass for controlled workflows,
- local workspace,
- command/log/diff evidence capture.

Agent runs are scoped per project, so multiple projects can run concurrently. Active run state and durations are surfaced through `/api/projects` and project pages.

## Eval And Review

Eval detects supported runtimes and runs available checks:

- lint,
- typecheck,
- unit tests,
- build,
- smoke/runtime checks where available.

Review inspects the product outcome, workspace runtime, Brain depth, task completion, latest Eval state, UI skill evidence, GitHub publish state where relevant, and git cleanliness where relevant. Startup uses a pre-publish review mode that does not require a completed GitHub publish or clean git state before the draft PR exists.

## Runtime Runner

The runtime service detects and controls:

- Static HTML,
- Vite/React,
- Next.js,
- Node services,
- Python/FastAPI,
- Rust,
- Go,
- Docker Compose.

The project page can start, stop, and open the detected local URL. Runtime state is recorded so the user can supervise previewability from the Web UI.

## GitHub Publishing

GitHub Publish is preview-driven and does not use `git add --all`.

The publish service:

1. Validates workspace, GitHub URL, token, branch, and base branch.
2. Builds a publish preview with branch, base, commit message, PR title/body, publishable files, excluded files, and blockers.
3. Excludes local/private paths such as `.agent/`, `.env`, IDE folders, dependency directories, build output, caches, and other unsafe files.
4. Stages only publishable paths from the preview.
5. Commits only when publishable changes exist.
6. Pushes the batch branch.
7. Reuses an open PR for the same head/base when present.
8. Creates a draft PR by default.
9. Never merges into `main`.

## Monitoring

Dashboard and run panels poll JSON APIs and update in place. They expose:

- active run,
- latest run,
- current task,
- running duration,
- total token estimate,
- task counts,
- logs,
- diff summary,
- full diff,
- GitHub publish status.

## Self-Repair

AgentOS includes a self-repair module that can create or select a repair task against this repository, run Codex CLI in write mode, run Eval, and record evidence. Self-repair bypasses the normal eval gate only for the controlled repair run so that a broken project can still attempt a fix, then it re-runs verification.

## Security And Local Safety

- GitHub tokens are read only from environment variables.
- Tokens are not stored in SQLite.
- Publish logs redact authorization headers.
- Write mode requires explicit confirmation.
- GitHub draft PRs are reviewable and are not auto-merged.
- Generated project publishing excludes private/local files.
