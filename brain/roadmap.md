# Roadmap

## Current Stabilization

- Prove the full PRD requirement set against current code, tests, browser/runtime behavior, and GitHub behavior.
- Keep Brain documents in valid Chinese so future agents do not inherit corrupted product memory.
- Keep Startup batch execution gated by Eval and pre-publish review before draft PR creation.
- Keep GitHub Publish preview-driven and free of `git add --all`.
- Keep AgentOS pages localized, monitorable, and usable on desktop and mobile.

## Next Engineering Hardening

- Add first-class browser automation support for visual regression and screenshot evidence. Current HTTP and build checks are strong, but visual review should become a repeatable local test instead of a manual/plugin-dependent step.
- Add persistent batch records instead of inferring batches from task source/description, so batch status can be shown independently of task status.
- Add richer run detail pages for EvalResult, ToolRun, AgentRun, and batch execution timeline.
- Add a formal project import flow for existing repositories with explicit confirmation of detected runtime, Brain strategy, and GitHub remote.
- Add explicit token accounting when Codex CLI exposes usage, while retaining the current estimate fallback.
- Add CI-style report export that bundles tests, evals, review, GitHub publish preview, and screenshots into one audit artifact.

## Product Expansion After AgentOS Stabilizes

- Run the 10 stress-suite project directions as real long-running projects, not just project records.
- Use the stress-suite projects to validate PM reasoning, technology-stack selection, runtime detection, auto-repair, and GitHub publishing under varied stacks.
- Add deeper support for Python/FastAPI, Rust, Go, and Docker Compose scaffolding and evals as those stress projects expose real needs.
- Add a browser adapter for generated project visual checks, including responsive layout, overflow, console errors, and interaction smoke tests.

## Deferred

- Multi-user SaaS.
- Role-based permissions.
- Hosted remote workers.
- Automatic PR merge.
- Non-GitHub forge support.
- Plugin marketplace.
