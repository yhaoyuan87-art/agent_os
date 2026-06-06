# Roadmap

## Now

- Stabilize the local single-agent execution console.
- Keep Brain, Task, Eval, Tools, Agent, and GitHub Publish flows coherent from the project detail page.
- Improve the project dashboard so the first screen answers:
  - What is the current task?
  - Is the eval gate open?
  - Are tools healthy?
  - What happened in the last agent run?
  - Is there anything ready to publish?
- Harden GitHub Publish with clearer error handling and better PR output extraction.
- Add tests around task document sync, brain path safety, eval gate behavior, and GitHub publish input validation.
- Replace default create-next-app README sections with Agent OS-specific setup and usage docs.

## Next

- Add a proper project overview dashboard instead of a plain module launcher.
- Add run detail pages for Eval, ToolRun, and AgentRun.
- Add safer GitHub publish preview:
  - current branch
  - files that will be committed
  - target repository
  - target base branch
  - PR title and draft status
- Add support for reusing an existing PR for the same branch.
- Add task-to-agent automation:
  - suggest next task
  - mark task done after successful write run and passing eval
  - link agent run, eval run, and PR in one timeline
- Add structured error categories for blocked runs, failed commands, missing credentials, and unsupported workspaces.
- Add Browser tool adapter after the core filesystem, terminal, GitHub, eval, and agent loop is reliable.

## Later

- Add authentication if Agent OS moves beyond local-only usage.
- Support team workflows and shared project state.
- Add remote execution workers for long-running agent tasks.
- Add richer provider abstraction beyond Codex CLI.
- Add CI integration that imports GitHub Actions or other CI statuses into the eval gate.
- Add issue tracker integrations for GitHub Issues, Linear, or Jira.
- Add policy controls for which paths an agent may modify.
- Add audit exports for agent runs, diffs, evals, and PRs.
- Add packaged desktop distribution once the local workflow is stable.
