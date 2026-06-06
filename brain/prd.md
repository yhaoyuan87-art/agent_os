# PRD

## Problem

Solo builders and small teams often manage AI-assisted execution across scattered surfaces: project notes, task lists, terminal checks, GitHub state, and agent run logs. The result is a fragile loop:

- Project intent is not kept near execution.
- Tasks are not consistently translated into agent-readable context.
- Quality checks are easy to skip before asking an agent to modify code.
- Agent output, diffs, and GitHub publishing are not captured in one project record.
- Local credentials and repository paths need to remain private while still enabling useful automation.

Agent OS solves this by acting as a local single-agent operating console for a project. It keeps the project brain, task state, eval gate, tool health, agent runs, and GitHub publish workflow in one place.

## Goals

- Provide a local dashboard for managing multiple Agent OS projects.
- Store structured project metadata in SQLite while keeping project brain documents as Markdown files in the workspace.
- Turn tasks into execution-ready `.agent` documents that a coding agent can consume.
- Run lint, typecheck, test, and build checks before agent execution.
- Record tool health for filesystem, terminal, and GitHub integrations.
- Execute safe agent runs through dry-run, read-only, and write-enabled modes.
- Capture logs, command output, diff summaries, and full diffs for each agent run.
- Publish local changes to GitHub by creating a branch, committing, pushing, and opening a pull request.
- Keep GitHub tokens out of the database and read them only from local environment variables.

## Non-goals

- Agent OS is not a multi-user SaaS product in the current version.
- It does not replace GitHub, CI, issue trackers, or code review tools.
- It does not store repository contents in the database.
- It does not manage long-lived secrets beyond reading local environment variables.
- It does not automatically merge pull requests or bypass human review.
- It does not attempt to support every possible project workflow before the core single-agent loop is reliable.

## User Stories

- As a builder, I can create a project with a local repository path and GitHub URL so Agent OS knows what workspace to operate on.
- As a builder, I can edit PRD, architecture, roadmap, backlog, and ADR Markdown files from the browser while keeping them on disk.
- As a builder, I can create and update tasks so the current task, sprint, done checklist, and eval checklist stay synchronized under `.agent`.
- As a builder, I can run eval checks and see whether the agent gate is ready, blocked, or only partially ready.
- As a builder, I can inspect tool health before relying on filesystem, terminal, or GitHub capabilities.
- As a builder, I can run the agent in dry-run mode to capture context and repository state without changing files.
- As a builder, I can run Codex in read-only mode to verify connectivity and inspect a task safely.
- As a builder, I can explicitly confirm write mode for a selected task before allowing file changes.
- As a builder, I can review agent logs and diffs after a run.
- As a builder, I can publish local changes to GitHub as a pull request without copying commands by hand.
