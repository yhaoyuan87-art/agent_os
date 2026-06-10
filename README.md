# AgentOS

> Local-first AI product factory: turn a product idea into Brain docs, executable task batches, verified code, and reviewable GitHub draft PRs.

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=nextdotjs)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)](https://react.dev/)
[![Prisma](https://img.shields.io/badge/Prisma-SQLite-2d3748?logo=prisma)](https://www.prisma.io/)
[![Tests](https://img.shields.io/badge/tests-Vitest-6e9f18?logo=vitest&logoColor=white)](https://vitest.dev/)

AgentOS is a local Web control plane for building real software products with AI agents. A user can create a new project or import an existing local project, describe an intent, let a PM/architect agent clarify and pressure-test the idea, generate Brain documents, split executable task batches, run Codex CLI, verify results, attempt self-repair, and publish each approved batch as a GitHub draft pull request.

The goal is not to generate throwaway MVP pages. AgentOS is designed to supervise serious local projects with real folders, git history, runtime preview, Eval evidence, agent logs, token accounting, and reviewable GitHub output.

## Why AgentOS

- **Product thinking before code**: PM/architect agents must ask demand-specific follow-up questions, challenge weak assumptions, and recommend a suitable stack before writing Brain docs.
- **Local-first execution**: projects live on disk, usually under `F:\`, with SQLite metadata and no hosted worker dependency.
- **Evidence-driven delivery**: every agent run records command, logs, final message, diff summary, full diff, duration, and token estimates.
- **Eval and repair loop**: task execution is gated by Eval and review; failures create auto-repair tasks before blocking the user.
- **Safe GitHub publishing**: publishing is preview-driven, stages only approved publishable paths, creates draft PRs, and never auto-merges `main`.
- **Runtime supervision**: supported projects can be started, stopped, opened, and monitored from the Web UI.

## Core Workflow

```mermaid
flowchart LR
  A["Product idea"] --> B["PM / architect clarification"]
  B --> C["Brain docs"]
  C --> D["Task batches"]
  D --> E["Codex CLI execution"]
  E --> F["Eval + review"]
  F -->|pass| G["GitHub draft PR"]
  F -->|fail| H["Auto-repair task"]
  H --> E
```

## Features

- Project dashboard with active agent status, running duration, current task, task counts, and token totals.
- New project flow with slug generation, local folder creation, optional public GitHub repository creation, and startup intake reuse.
- Brain workspace for `prd.md`, `architecture.md`, `roadmap.md`, and `backlog.md`.
- Startup flow for new products and existing products, with semantic Brain merging for incremental work.
- Task management with status history and startup batch execution.
- Agent runner backed by Codex CLI through stdin for long prompts.
- Eval service for lint, typecheck, unit tests, build, smoke, and runtime checks where available.
- Self-repair module for controlled attempts to fix AgentOS itself or generated projects.
- Runtime service for Static HTML, Vite/React, Next.js, Node services, Python/FastAPI, Rust, Go, and Docker Compose projects.
- GitHub publish preview that excludes local/private files and creates reusable draft PRs.

## Tech Stack

- **App**: Next.js 16 App Router, React 19, TypeScript
- **Data**: Prisma, SQLite
- **Styling**: Tailwind CSS 4 plus project-specific UI components
- **Automation**: Codex CLI, git, GitHub REST API, local toolchains
- **Testing**: Vitest

## Quick Start

```powershell
git clone <repo-url>
cd agent_os
npm install
npx prisma generate
npm run dev
```

Open [http://localhost:3000/projects](http://localhost:3000/projects).

## Environment

Create a local `.env` file:

```env
DATABASE_URL="file:./prisma/dev.db"
GITHUB_TOKEN="github_pat_xxx"
```

`GITHUB_TOKEN` or `GH_TOKEN` is optional for local-only use, but required for repository creation, repository deletion, push, and draft PR creation.

AgentOS does not store GitHub tokens in SQLite. Tokens are read from local environment variables and authorization headers are redacted from logs.

## Common Commands

```powershell
npm run dev       # start the Web app
npm run build     # production build
npm run lint      # lint
npm test          # run Vitest
```

## GitHub Publishing Model

GitHub publishing is intentionally conservative:

1. Build a preview with branch, base, commit message, PR title, PR body, publishable paths, excluded paths, and blockers.
2. Exclude local/private files such as `.agent/`, `.env`, IDE folders, dependency folders, caches, build output, and other unsafe paths.
3. Stage only publishable paths from the preview.
4. Commit only when publishable changes exist.
5. Push the batch branch.
6. Reuse an open PR for the same head/base when possible.
7. Create a draft PR by default.

AgentOS does not use blind `git add --all` and does not merge pull requests automatically.

## Project Memory

Each project is organized around Brain documents:

- `prd.md`: product intent, goals, non-goals, users, flows, acceptance criteria
- `architecture.md`: system boundaries, data model, execution model, safety rules
- `roadmap.md`: current stabilization, next hardening, expansion, deferred work
- `backlog.md`: prioritized implementation and quality tasks

For existing products, new requirements should be merged semantically into existing Brain docs instead of replacing the whole product memory with a narrow new request.

## Repository Layout

```text
src/app/                 Next.js pages, route handlers, and server actions
src/components/          UI components
src/lib/agent/           Codex CLI execution, run history, token accounting
src/lib/brain/           Brain document loading and persistence
src/lib/eval/            Eval detection and execution
src/lib/product/         Startup PM flow and batch policy
src/lib/projects/        Project creation, deletion, and query services
src/lib/repair/          Self-repair workflows
src/lib/review/          Project review gates
src/lib/runtime/         Runtime detection and process control
src/lib/tools/           Tool execution and GitHub publishing helpers
prisma/                  SQLite schema and local database
brain/                   AgentOS product memory
```

## Safety Notes

- Keep secrets in local environment variables, never in Brain docs or generated commits.
- Review draft PRs before merging.
- Treat Eval and review failures as product defects, not noise.
- Do not publish `.agent/`, `.env`, IDE metadata, dependency folders, caches, or generated local-only evidence.

## Roadmap

Near-term hardening focuses on repeatable browser visual review, persistent batch records, richer run detail pages, project import flow, explicit token accounting, and CI-style audit reports.

Longer term, AgentOS should validate itself by producing and maintaining serious projects across Go, Rust, Python/FastAPI, Docker Compose, Next.js, Vite/React, Node realtime systems, simulation/game projects, AI knowledge tools, and data quality systems.
