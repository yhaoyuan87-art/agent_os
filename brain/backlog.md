# Backlog

## High Priority

- Build repeatable browser visual review tooling:
  - desktop and mobile screenshots,
  - horizontal overflow detection,
  - console error collection,
  - core interaction smoke tests,
  - generated-project URL checks.
- Persist batch entities:
  - batch number,
  - branch,
  - task ids,
  - execution status,
  - eval status,
  - review status,
  - repair attempts,
  - draft PR URL.
- Add a batch timeline UI that links task history, agent runs, evals, review reports, repair attempts, and publish output.
- Add review report persistence so pre-publish review evidence is visible after Startup publishes or blocks.
- Add full API documentation for `/api/projects`, runtime controls, publish preview, startup actions, and stress-suite creation.

## Medium Priority

- Add run detail pages for AgentRun, EvalResult, and ToolRun.
- Add project import wizard for existing repos.
- Add richer GitHub token capability checks and user-facing scope diagnostics.
- Add explicit package manager detection and lockfile-aware commands for generated projects.
- Add persistent settings for default project parent folder, GitHub owner, and preferred Codex model.
- Add environment setup diagnostics for Codex CLI, git, Node, Python, Rust, Go, Docker, and GitHub token.
- Add structured error categories for blocked runs, failed commands, missing credentials, unsupported runtime, timeout, and publish conflict.

## Stress Project Queue

- Go high-concurrency service monitoring console.
- Rust local file index/search tool.
- Python/FastAPI machine-learning experiment manager.
- Docker Compose multi-service lab.
- Next.js content/community platform.
- Vite/React data visualization workbench.
- Node realtime task queue and WebSocket console.
- Simulation/game project.
- Local AI knowledge navigator.
- Multi-source data quality auditor.

## Quality Tasks

- Add tests for pre-publish review report persistence once persistence exists.
- Add tests for batch entity transitions once batch records exist.
- Add tests for browser visual review once a browser adapter is available.
- Add tests for GitHub delete behavior when token is missing, repo already deleted, and repo permission is insufficient.
- Add tests for runtime start/stop behavior across unavailable local toolchains.

## Deferred

- Authentication.
- Team workflows.
- Remote execution workers.
- Automatic PR merge.
- Issue tracker integrations.
- Secret management UI.
- Visual workflow builder.
