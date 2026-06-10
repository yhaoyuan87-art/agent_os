import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { AgentRun, Project, Task } from "@prisma/client";
import { estimateAgentUsage, type AgentUsage } from "@/lib/agent/agent-usage";
import { getEvalGate, getEvalWorkspace } from "@/lib/eval/eval-service";
import { getToolHealth } from "@/lib/tools/tool-service";
import { prisma } from "@/lib/db/prisma";

export const AGENT_RUN_STATUSES = {
  PENDING: "PENDING",
  RUNNING: "RUNNING",
  COMPLETED: "COMPLETED",
  FAILED: "FAILED",
  BLOCKED: "BLOCKED",
} as const;

export const EXECUTION_PROVIDERS = {
  CODEX_DRY_RUN: "codex-dry-run",
  CODEX_CLI: "codex-cli",
} as const;

export const AGENT_EXECUTION_MODES = {
  DRY_RUN: "DRY_RUN",
  CODEX_READ_ONLY: "CODEX_READ_ONLY",
  CODEX_WRITE: "CODEX_WRITE",
} as const;

type RunAgentOptions = {
  taskId?: string | null;
  allowPartial?: boolean;
  useCodexCli?: boolean;
  executionMode?: string | null;
  confirmWrite?: boolean;
  bypassEvalGate?: boolean;
};

type ExecutionContext = {
  project: Project;
  task: Task | null;
  workspace: string;
  mode: AgentExecutionMode;
  tools: AgentToolContextItem[];
  skillSetupLog?: string;
};

type ExecutionResult = {
  command: string;
  log: string;
  diffSummary: string | null;
  diff?: string | null;
  failed?: boolean;
  usage?: AgentUsage;
};

type AgentExecutionMode =
  (typeof AGENT_EXECUTION_MODES)[keyof typeof AGENT_EXECUTION_MODES];

type AgentToolContextItem = {
  id: string;
  label: string;
  status: string;
  capabilities: string[];
  summary: string;
};

type ExecutionProvider = {
  id: string;
  label: string;
  execute: (context: ExecutionContext) => Promise<ExecutionResult>;
};

const COMMAND_TIMEOUT_MS = 3 * 60 * 1000;
const CODEX_CLI_TIMEOUT_MS = 3 * 60 * 60 * 1000;
const STALE_RUN_TIMEOUT_MS = CODEX_CLI_TIMEOUT_MS + 10 * 60 * 1000;
const ACTIVE_PROCESS_GRACE_MS = 5 * 60 * 1000;
const DEFAULT_CODEX_CLI_MODEL = "gpt-5.5";
const DEFAULT_AGENT_PROXY = "http://127.0.0.1:10808";
let cachedDefaultProxyReachable: boolean | null = null;

export async function listAgentRuns(projectId: string) {
  return prisma.agentRun.findMany({
    where: { projectId },
    include: { task: true },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
}

export async function runAgentTask(
  projectId: string,
  options: RunAgentOptions = {},
) {
  const project = await getProjectOrThrow(projectId);
  const mode = normalizeExecutionMode(options);
  const task = options.taskId
    ? await getTaskOrThrow(projectId, options.taskId)
    : await getDefaultRunnableTask(projectId);
  const gate = await getEvalGate(projectId, {
    allowPartial: Boolean(options.allowPartial),
  });
  const activeRun = await getActiveAgentRun(projectId);

  if (activeRun) {
    return activeRun;
  }

  if (!options.bypassEvalGate && !gate.passed) {
    return prisma.agentRun.create({
      data: {
        projectId,
        taskId: task?.id ?? null,
        provider: getProviderId(options),
        mode,
        status: AGENT_RUN_STATUSES.BLOCKED,
        log: gate.summary,
        error: gate.summary,
        completedAt: new Date(),
      },
      include: { task: true },
    });
  }

  const workspace = await getEvalWorkspace(project);

  if (!workspace) {
    return prisma.agentRun.create({
      data: {
        projectId,
        taskId: task?.id ?? null,
        provider: getProviderId(options),
        mode,
        status: AGENT_RUN_STATUSES.BLOCKED,
        log: "Agent run blocked: project repoPath is not configured or is not a valid directory.",
        error:
          "Agent run blocked: project repoPath is not configured or is not a valid directory.",
        completedAt: new Date(),
      },
      include: { task: true },
    });
  }

  if (mode === AGENT_EXECUTION_MODES.CODEX_WRITE) {
    const writeBlockReason = validateWriteMode(options, task);

    if (writeBlockReason) {
      return prisma.agentRun.create({
        data: {
          projectId,
          taskId: task?.id ?? null,
          provider: getProviderId(options),
          mode,
          status: AGENT_RUN_STATUSES.BLOCKED,
          log: writeBlockReason,
          error: writeBlockReason,
          completedAt: new Date(),
        },
        include: { task: true },
      });
    }
  }

  const provider = getExecutionProvider(getProviderId(options));
  const tools = await getAgentToolContext(projectId);
  const skillSetupLog =
    mode === AGENT_EXECUTION_MODES.CODEX_WRITE
      ? await ensureProjectUiSkills(workspace)
      : "";
  const run = await prisma.agentRun.create({
    data: {
      projectId,
      taskId: task?.id ?? null,
      provider: provider.id,
      mode,
      status: AGENT_RUN_STATUSES.RUNNING,
      startedAt: new Date(),
    },
    include: { task: true },
  });

  try {
    const result = await provider.execute({
      project,
      task,
      workspace,
      mode,
      tools,
      skillSetupLog,
    });

    return prisma.agentRun.update({
      where: { id: run.id },
      data: {
        status: result.failed
          ? AGENT_RUN_STATUSES.FAILED
          : AGENT_RUN_STATUSES.COMPLETED,
        command: result.command,
        log: result.log,
        diffSummary: result.diffSummary,
        diff: result.diff,
        error: result.failed ? result.log : null,
        promptTokens: result.usage?.promptTokens,
        outputTokens: result.usage?.outputTokens,
        totalTokens: result.usage?.totalTokens,
        estimatedTokens: result.usage?.estimatedTokens ?? false,
        completedAt: new Date(),
      },
      include: { task: true },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Agent execution failed.";

    return prisma.agentRun.update({
      where: { id: run.id },
      data: {
        status: AGENT_RUN_STATUSES.FAILED,
        error: message,
        log: message,
        completedAt: new Date(),
      },
      include: { task: true },
    });
  }
}

function getExecutionProvider(providerId: string): ExecutionProvider {
  if (providerId === EXECUTION_PROVIDERS.CODEX_DRY_RUN) {
    return createCodexProvider();
  }

  if (providerId === EXECUTION_PROVIDERS.CODEX_CLI) {
    return createCodexCliProvider();
  }

  throw new Error(`Unsupported execution provider: ${providerId}`);
}

function createCodexProvider(): ExecutionProvider {
  return {
    id: EXECUTION_PROVIDERS.CODEX_DRY_RUN,
    label: "Codex Dry Run",
    execute: async ({ project, task, workspace, tools, skillSetupLog }) => {
      const gitProbe = await runCommand("git rev-parse --is-inside-work-tree", workspace);
      const toolContext = formatToolContext(tools);

      if (gitProbe.exitCode !== 0) {
        return {
          command: "git rev-parse --is-inside-work-tree",
          log: [
            "# CodexProvider Dry Run",
            "",
            `Project: ${project.name}`,
            `Workspace: ${workspace}`,
            `Task: ${task ? task.title : "No task selected"}`,
            "",
            "## Tool Context",
            "",
            toolContext,
            "",
            "## UI Skill Setup",
            "",
            skillSetupLog || "Dry run did not install UI skills.",
            "",
            "No git repository was detected in this workspace.",
            "Agent OS can still use the project path, but diff tracking needs a git repository.",
          ].join("\n"),
          diffSummary: "No git repository detected.",
        };
      }

      const diff = await collectGitDiff(workspace);
      const command = "git status --short && git diff --stat";
      const log = [
        "# CodexProvider Dry Run",
        "",
        `Project: ${project.name}`,
        `Workspace: ${workspace}`,
        `Task: ${task ? task.title : "No task selected"}`,
        "",
        "## Tool Context",
        "",
        toolContext,
        "",
        "## UI Skill Setup",
        "",
        skillSetupLog || "Dry run did not install UI skills.",
        "",
        "This P5 provider records execution context and repository state only.",
        "Automatic code modification will be introduced after the execution loop is reviewed.",
        "",
        "## Git Status",
        "",
        formatCommandOutput(diff.status),
        "",
        "## Diff Summary",
        "",
        formatCommandOutput(diff.stat),
      ].join("\n");

      return {
        command,
        log,
        diffSummary: diff.summary,
        diff: diff.full,
      };
    },
  };
}

function createCodexCliProvider(): ExecutionProvider {
  return {
    id: EXECUTION_PROVIDERS.CODEX_CLI,
    label: "Codex CLI",
    execute: async ({ project, task, workspace, mode, tools, skillSetupLog }) => {
      const outputFile = path.join(
        os.tmpdir(),
        `agent-os-codex-${randomUUID()}.txt`,
      );
      const toolContext = formatToolContext(tools);
      const prompt = renderCodexPrompt(
        project,
        task,
        workspace,
        mode,
        toolContext,
      );
      const sandbox =
        mode === AGENT_EXECUTION_MODES.CODEX_WRITE
          ? "workspace-write"
          : "read-only";
      const args = [
        "exec",
        "--config",
        'service_tier="fast"',
        "--cd",
        workspace,
        "--sandbox",
        sandbox,
        "--skip-git-repo-check",
        "--output-last-message",
        outputFile,
        "-",
      ];
      const model = optionalText(process.env.CODEX_CLI_MODEL) ?? DEFAULT_CODEX_CLI_MODEL;

      if (model) {
        args.splice(1, 0, "--model", model);
      }

      const executable = getCodexCliPath();
      const execution = await runExecutable(
        executable,
        args,
        workspace,
        CODEX_CLI_TIMEOUT_MS,
        prompt,
      );
      const lastMessage = await readOptionalTextFile(outputFile);
      await fs.rm(outputFile, { force: true });
      const diff = await collectGitDiff(workspace);
      const usage = estimateAgentUsage(prompt, execution.output, lastMessage);

      const command = `${executable} ${args.map(formatCliArg).join(" ")} < prompt via stdin`;
      const log = [
        "# Codex CLI",
        "",
        `Project: ${project.name}`,
        `Workspace: ${workspace}`,
        `Task: ${task ? task.title : "No task selected"}`,
        `Mode: ${mode}`,
        `Sandbox: ${sandbox}`,
        `Model: ${model}`,
        `Exit Code: ${execution.exitCode ?? "unknown"}`,
        "",
        "## Tool Context",
        "",
        toolContext,
        "",
        "## UI Skill Setup",
        "",
        skillSetupLog || "No UI skill setup log.",
        "",
        "## Token Usage",
        "",
        `${usage.estimatedTokens ? "Estimated" : "Measured"} prompt=${usage.promptTokens}, output=${usage.outputTokens}, total=${usage.totalTokens}`,
        "",
        "## Last Message",
        "",
        lastMessage || "No final message was written.",
        "",
        "## CLI Output",
        "",
        execution.output.trim() || "No output.",
      ].join("\n");

      return {
        command,
        log,
        diffSummary:
          diff.summary !== "No diff."
            ? diff.summary
            : lastMessage || execution.output.trim() || "No diff.",
        diff: diff.full,
        failed: execution.exitCode !== 0,
        usage,
      };
    },
  };
}

async function collectGitDiff(workspace: string) {
  const status = await runCommand("git status --short", workspace);
  const stat = await runCommand("git diff --stat", workspace);
  const trackedDiff = await runCommand("git diff", workspace);
  const untrackedDiff = await renderUntrackedDiff(workspace);
  const summary = [stat.output.trim(), status.output.trim()]
    .filter(Boolean)
    .join("\n");
  const full = [trackedDiff.output.trim(), untrackedDiff]
    .filter(Boolean)
    .join("\n\n");

  return {
    status,
    stat,
    summary: summary || "No diff.",
    full: full || "No diff.",
  };
}

async function renderUntrackedDiff(workspace: string) {
  const untracked = await runCommand("git ls-files --others --exclude-standard", workspace);
  const files = untracked.output
    .split(/\r?\n/)
    .map((file) => file.trim())
    .filter(Boolean);
  const rendered = await Promise.all(
    files.slice(0, 20).map((file) => renderUntrackedFileDiff(workspace, file)),
  );

  return rendered.filter(Boolean).join("\n\n");
}

async function renderUntrackedFileDiff(workspace: string, relativeFile: string) {
  const absoluteWorkspace = path.resolve(workspace);
  const absoluteFile = path.resolve(absoluteWorkspace, relativeFile);
  const workspacePrefix = absoluteWorkspace.endsWith(path.sep)
    ? absoluteWorkspace
    : `${absoluteWorkspace}${path.sep}`;

  if (
    !absoluteFile
      .toLocaleLowerCase()
      .startsWith(workspacePrefix.toLocaleLowerCase())
  ) {
    return "";
  }

  const stats = await fs.stat(absoluteFile).catch(() => null);

  if (!stats?.isFile()) {
    return "";
  }

  const buffer = await fs.readFile(absoluteFile);
  const normalizedPath = relativeFile.replaceAll("\\", "/");

  if (buffer.includes(0)) {
    return [
      `diff --git a/${normalizedPath} b/${normalizedPath}`,
      "new file mode 100644",
      `Binary files /dev/null and b/${normalizedPath} differ`,
    ].join("\n");
  }

  const text = buffer.toString("utf8");
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const endsWithNewline = text.endsWith("\n");

  if (endsWithNewline) {
    lines.pop();
  }

  return [
    `diff --git a/${normalizedPath} b/${normalizedPath}`,
    "new file mode 100644",
    "--- /dev/null",
    `+++ b/${normalizedPath}`,
    "@@",
    ...lines.map((line) => `+${line}`),
    ...(endsWithNewline ? [] : ["\\ No newline at end of file"]),
  ].join("\n");
}

function runCommand(command: string, cwd: string) {
  return new Promise<{ exitCode: number | null; output: string }>((resolve) => {
    const child = spawn(command, [], {
      cwd,
      shell: true,
      windowsHide: true,
      env: createAgentEnvironment(),
      detached: process.platform !== "win32",
    });

    let output = "";
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      terminateProcessTree(child.pid);
      resolve({
        exitCode: 1,
        output: `${output}\n\n[Command timed out after ${COMMAND_TIMEOUT_MS / 1000}s]`,
      });
    }, COMMAND_TIMEOUT_MS);

    child.stdout?.on("data", (data: Buffer) => {
      output += data.toString();
    });

    child.stderr?.on("data", (data: Buffer) => {
      output += data.toString();
    });

    child.on("error", (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve({
        exitCode: 1,
        output: error.message,
      });
    });

    child.on("close", (exitCode) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve({
        exitCode,
        output,
      });
    });
  });
}

function runExecutable(
  executable: string,
  args: string[],
  cwd: string,
  timeoutMs = COMMAND_TIMEOUT_MS,
  input?: string,
) {
  return new Promise<{ exitCode: number | null; output: string }>((resolve) => {
    const child = spawn(executable, args, {
      cwd,
      shell: false,
      stdio: [input ? "pipe" : "ignore", "pipe", "pipe"],
      windowsHide: true,
      env: createAgentEnvironment(),
      detached: process.platform !== "win32",
    });

    let output = "";
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      terminateProcessTree(child.pid);
      resolve({
        exitCode: 1,
        output: `${output}\n\n[Command timed out after ${timeoutMs / 1000}s]`,
      });
    }, timeoutMs);

    child.stdout?.on("data", (data: Buffer) => {
      output += data.toString();
    });

    child.stderr?.on("data", (data: Buffer) => {
      output += data.toString();
    });

    if (input && child.stdin) {
      child.stdin.end(input, "utf8");
    }

    child.on("error", (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve({
        exitCode: 1,
        output: error.message,
      });
    });

    child.on("close", (exitCode) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve({
        exitCode,
        output,
      });
    });
  });
}

function formatCommandOutput(result: { exitCode: number | null; output: string }) {
  const output = result.output.trim() || "No output.";

  if (result.exitCode === 0) {
    return output;
  }

  return `[exit ${result.exitCode ?? "unknown"}]\n${output}`;
}

function createAgentEnvironment(): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    CI: "1",
  };
  const agentProxy = resolveAgentProxy();

  if (agentProxy) {
    environment.ALL_PROXY = agentProxy;
    environment.HTTPS_PROXY = agentProxy;
    environment.HTTP_PROXY = agentProxy;
    environment.all_proxy = agentProxy;
    environment.https_proxy = agentProxy;
    environment.http_proxy = agentProxy;
  } else {
    delete environment.ALL_PROXY;
    delete environment.HTTPS_PROXY;
    delete environment.HTTP_PROXY;
    delete environment.all_proxy;
    delete environment.https_proxy;
    delete environment.http_proxy;
  }

  for (const key of Object.keys(environment)) {
    if (key.toLowerCase() === "node_env") {
      delete environment[key];
    }
  }

  return environment;
}

function resolveAgentProxy() {
  const configuredProxy = optionalText(process.env.AGENTOS_AGENT_PROXY);

  if (configuredProxy) {
    return configuredProxy.toLowerCase() === "none" ? null : configuredProxy;
  }

  return isDefaultAgentProxyReachable() ? DEFAULT_AGENT_PROXY : null;
}

function isDefaultAgentProxyReachable() {
  if (cachedDefaultProxyReachable !== null) {
    return cachedDefaultProxyReachable;
  }

  const probe = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      [
        "$client = [System.Net.Sockets.TcpClient]::new();",
        "try {",
        "  $iar = $client.BeginConnect('127.0.0.1',10808,$null,$null);",
        "  if (-not $iar.AsyncWaitHandle.WaitOne(500,$false)) { exit 1 }",
        "  $client.EndConnect($iar);",
        "  exit 0",
        "} catch {",
        "  exit 1",
        "} finally {",
        "  $client.Close()",
        "}",
      ].join(" "),
    ],
    {
      encoding: "utf8",
      timeout: 1500,
      windowsHide: true,
      stdio: "ignore",
    },
  );

  cachedDefaultProxyReachable = probe.status === 0;

  return cachedDefaultProxyReachable;
}

function getProviderId(options: RunAgentOptions) {
  const mode = normalizeExecutionMode(options);

  return mode === AGENT_EXECUTION_MODES.CODEX_READ_ONLY ||
    mode === AGENT_EXECUTION_MODES.CODEX_WRITE ||
    options.useCodexCli
    ? EXECUTION_PROVIDERS.CODEX_CLI
    : EXECUTION_PROVIDERS.CODEX_DRY_RUN;
}

function normalizeExecutionMode(options: RunAgentOptions): AgentExecutionMode {
  const requestedMode = optionalText(options.executionMode)?.toUpperCase();

  if (
    requestedMode &&
    Object.values(AGENT_EXECUTION_MODES).includes(
      requestedMode as AgentExecutionMode,
    )
  ) {
    return requestedMode as AgentExecutionMode;
  }

  return options.useCodexCli
    ? AGENT_EXECUTION_MODES.CODEX_READ_ONLY
    : AGENT_EXECUTION_MODES.DRY_RUN;
}

function validateWriteMode(options: RunAgentOptions, task: Task | null) {
  if (!options.taskId || !task) {
    return "Codex write mode blocked: select a specific task before allowing file changes.";
  }

  if (!options.confirmWrite) {
    return "Codex write mode blocked: explicit write confirmation is required.";
  }

  return null;
}

function getCodexCliPath() {
  const configuredPath = optionalText(process.env.CODEX_CLI_PATH);

  if (configuredPath) {
    return configuredPath;
  }

  if (process.platform === "win32") {
    return path.join(
      os.homedir(),
      "AppData",
      "Local",
      "OpenAI",
      "Codex",
      "bin",
      "codex.exe",
    );
  }

  return "codex";
}

function renderCodexPrompt(
  project: Project,
  task: Task | null,
  workspace: string,
  mode: AgentExecutionMode,
  toolContext: string,
) {
  const isWriteMode = mode === AGENT_EXECUTION_MODES.CODEX_WRITE;

  return [
    "You are running inside Agent OS as the Codex execution provider.",
    isWriteMode
      ? "You may modify files in the workspace to complete the selected task."
      : "This is a read-only connectivity test.",
    "Do not create commits. Do not push. Do not run destructive commands.",
    isWriteMode
      ? "Keep changes minimal and focused. Stop after implementing the task and summarize the diff."
      : "Inspect only what is necessary and return a concise execution summary.",
    "",
    `Project: ${project.name}`,
    `Workspace: ${workspace}`,
    `Task: ${task ? task.title : "No task selected"}`,
    task?.description ? `Task Description: ${task.description}` : "",
    `Execution Mode: ${mode}`,
    "",
    "Available Agent OS tools:",
    toolContext,
    "",
    "Mandatory frontend quality policy:",
    "- Every generated or modified frontend must use both UI quality systems: taste-skill for design direction and impeccable for audit/polish/harden.",
    "- If .agents/skills contains design-taste-frontend or impeccable, explicitly follow those skills for UI work.",
    "- AgentOS expects product-grade UI, not a thin static shell: domain-specific data, real interactions, responsive layout, accessible states, visible focus, polished typography, and no generic AI-purple dashboard defaults.",
    "- If the project has no UI, explain why this task has no frontend surface; otherwise UI quality is part of DONE.",
    "",
    "Before implementing, read the Brain documents and any README/package files in the workspace so the change follows the confirmed product intent.",
    "If the task touches UI, deliver a polished product-grade interface: strong visual hierarchy, responsive layout, refined spacing, accessible controls, useful empty/error states, and domain-specific copy. Avoid generic placeholder dashboards.",
    "For every UI task, include keyboard focus styles, accessible button/link states such as aria labels or aria-pressed where relevant, responsive media rules, and a real empty/error state. Verify the rendered interaction path when possible.",
    "When implementing search for a data-driven UI, search across the visible primary label/title/name plus important metadata and notes, not only a narrow description field. Placeholder examples must return matching visible items.",
    "For static HTML tasks, make sure index.html includes lang, viewport, main, h1, app.js, styles.css; app.js includes structured unique seed data when a data-driven MVP is requested; styles.css includes @media and focus styling.",
    "Use PASSED tools as available. Treat PARTIAL or NOT_RUN tools as limited and explain any limitation before relying on them.",
    "GitHub publishing is handled by Agent OS after your run through a reviewed publish plan. Do not create commits, push branches, or open pull requests yourself.",
    "",
    "Final response format:",
    "1. Result: PASS, FAIL, or NO_CHANGE, with one short reason.",
    "2. Checks run: list the commands or inspections you performed and their outcomes.",
    "3. Task received: restate the task and whether it was completed.",
    isWriteMode
      ? "4. Files changed: list changed files and why, or say none."
      : "4. Next step if write mode were enabled.",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

async function getAgentToolContext(projectId: string) {
  const health = await getToolHealth(projectId);

  return health.map((tool) => ({
    id: tool.id,
    label: tool.label,
    status: tool.latestRun?.status ?? "NOT_RUN",
    capabilities: tool.capabilities,
    summary: summarizeToolRun(tool.latestRun?.output),
  }));
}

function formatToolContext(tools: AgentToolContextItem[]) {
  if (!tools.length) {
    return "No tools registered.";
  }

  return tools
    .map((tool) =>
      [
        `- ${tool.id} (${tool.label})`,
        `  Status: ${tool.status}`,
        `  Capabilities: ${tool.capabilities.join(", ")}`,
        `  Latest check: ${tool.summary}`,
      ].join("\n"),
    )
    .join("\n");
}

function summarizeToolRun(output?: string | null) {
  const lines = output
    ?.split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (!lines?.length) {
    return "not checked yet";
  }

  return lines.slice(0, 3).join(" | ");
}

async function readOptionalTextFile(filePath: string) {
  try {
    return await fs.readFile(filePath, "utf8");
  } catch {
    return "";
  }
}

async function ensureProjectUiSkills(workspace: string) {
  const logs: string[] = [];
  const skillsRoot = path.join(workspace, ".agents", "skills");

  try {
    await fs.mkdir(skillsRoot, { recursive: true });
  } catch (error) {
    return `UI skill setup skipped: ${
      error instanceof Error ? error.message : "cannot create .agents/skills"
    }`;
  }

  const impeccableSource = await resolveImpeccableSkillSource().catch((error) => {
    logs.push(
      `impeccable source lookup failed: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    );
    return null;
  });
  const tasteSource = await resolveTasteSkillSource().catch((error) => {
    logs.push(
      `taste-skill source lookup failed: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    );
    return null;
  });

  if (impeccableSource) {
    await copySkillDirectory(
      impeccableSource,
      path.join(skillsRoot, "impeccable"),
      logs,
      "impeccable",
    );
  } else {
    logs.push("impeccable skill source not found; prompt-level rules still apply.");
  }

  if (tasteSource) {
    await copySkillDirectory(
      tasteSource,
      path.join(skillsRoot, "design-taste-frontend"),
      logs,
      "design-taste-frontend",
    );
  } else {
    logs.push("taste-skill source not found; prompt-level rules still apply.");
  }

  return logs.join("\n");
}

async function resolveImpeccableSkillSource() {
  const candidates = [
    path.join(os.tmpdir(), "agentos-skill-check-impeccable", ".agents", "skills", "impeccable"),
    path.join(os.tmpdir(), "agentos-skill-check-impeccable", "skill"),
  ];
  const existing = await firstExistingDirectory(candidates);

  if (existing) {
    return existing;
  }

  const cacheRoot = path.join(os.tmpdir(), "agentos-ui-skills", "impeccable");
  await ensureGitClone("https://github.com/pbakaus/impeccable.git", cacheRoot);
  return firstExistingDirectory([
    path.join(cacheRoot, ".agents", "skills", "impeccable"),
    path.join(cacheRoot, "skill"),
  ]);
}

async function resolveTasteSkillSource() {
  const candidates = [
    path.join(os.tmpdir(), "agentos-skill-check-taste", "skills", "taste-skill"),
    path.join(os.tmpdir(), "agentos-skill-check-taste", "skills", "gpt-tasteskill"),
  ];
  const existing = await firstExistingDirectory(candidates);

  if (existing) {
    return existing;
  }

  const cacheRoot = path.join(os.tmpdir(), "agentos-ui-skills", "taste-skill");
  await ensureGitClone("https://github.com/Leonxlnx/taste-skill.git", cacheRoot);
  return firstExistingDirectory([
    path.join(cacheRoot, "skills", "taste-skill"),
    path.join(cacheRoot, "skills", "gpt-tasteskill"),
  ]);
}

async function copySkillDirectory(
  source: string,
  destination: string,
  logs: string[],
  label: string,
) {
  try {
    await fs.rm(destination, { recursive: true, force: true });
    await fs.cp(source, destination, { recursive: true });
    logs.push(`${label} installed at ${path.relative(path.dirname(destination), destination)}.`);
  } catch (error) {
    logs.push(
      `${label} setup failed: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    );
  }
}

async function ensureGitClone(url: string, destination: string) {
  if (await directoryExists(destination)) {
    return;
  }

  await fs.mkdir(path.dirname(destination), { recursive: true });
  const result = await runExecutable(
    "git",
    ["clone", "--depth", "1", url, destination],
    path.dirname(destination),
    60 * 1000,
  );

  if (result.exitCode !== 0) {
    throw new Error(result.output || `git clone failed for ${url}`);
  }
}

async function firstExistingDirectory(candidates: string[]) {
  for (const candidate of candidates) {
    if (await directoryExists(candidate)) {
      return candidate;
    }
  }

  return null;
}

async function directoryExists(directory: string) {
  try {
    const stat = await fs.stat(directory);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

function formatCliArg(value: string) {
  if (/^[a-zA-Z0-9._:/\\=-]+$/.test(value)) {
    return value;
  }

  return JSON.stringify(value);
}

function optionalText(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function terminateProcessTree(pid?: number) {
  if (!pid) {
    return;
  }

  if (process.platform === "win32") {
    spawnSync("taskkill", ["/pid", String(pid), "/t", "/f"], {
      windowsHide: true,
      stdio: "ignore",
    });
    return;
  }

  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      return;
    }
  }
}

async function getProjectOrThrow(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });

  if (!project) {
    throw new Error("Project not found.");
  }

  return project;
}

export async function getActiveAgentRun(projectId: string) {
  const activeRun = await prisma.agentRun.findFirst({
    where: getActiveAgentRunWhere(projectId),
    include: { task: true },
    orderBy: { createdAt: "desc" },
  });

  if (!activeRun) {
    return null;
  }

  const startedAt = activeRun.startedAt ?? activeRun.createdAt;
  const isStale = Date.now() - startedAt.getTime() > STALE_RUN_TIMEOUT_MS;

  if (!isStale && (await isActiveRunStillAlive(projectId, activeRun, startedAt))) {
    return activeRun;
  }

  await prisma.agentRun.update({
    where: { id: activeRun.id },
    data: {
      status: AGENT_RUN_STATUSES.FAILED,
      error: "Agent run marked failed because the backing process is no longer active.",
      log:
        activeRun.log ??
        "Agent run marked failed because the backing process is no longer active.",
      completedAt: new Date(),
    },
  });

  return null;
}

async function isActiveRunStillAlive(
  projectId: string,
  activeRun: AgentRun,
  startedAt: Date,
) {
  if (Date.now() - startedAt.getTime() <= ACTIVE_PROCESS_GRACE_MS) {
    return true;
  }

  if (activeRun.provider !== EXECUTION_PROVIDERS.CODEX_CLI) {
    return true;
  }

  if (process.platform !== "win32") {
    return true;
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { repoPath: true },
  });
  const workspace = project?.repoPath ? path.resolve(project.repoPath) : null;

  if (!workspace) {
    return false;
  }

  return hasWindowsCodexProcessForWorkspace(workspace);
}

function hasWindowsCodexProcessForWorkspace(workspace: string) {
  const escapedWorkspace = workspace.replace(/'/g, "''");
  const command = [
    "$workspace = '" + escapedWorkspace + "';",
    "Get-CimInstance Win32_Process |",
    "Where-Object { $_.Name -ieq 'codex.exe' -and $_.CommandLine -like \"*$workspace*\" } |",
    "Select-Object -First 1 -ExpandProperty ProcessId",
  ].join(" ");
  const result = spawnSync(
    "powershell.exe",
    ["-NoProfile", "-Command", command],
    {
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
    },
  );

  return result.status === 0 && Boolean(result.stdout.trim());
}

function getActiveAgentRunWhere(projectId: string) {
  return {
    projectId,
    status: { in: [AGENT_RUN_STATUSES.PENDING, AGENT_RUN_STATUSES.RUNNING] },
  };
}

async function getTaskOrThrow(projectId: string, taskId: string) {
  const task = await prisma.task.findFirst({
    where: {
      id: taskId,
      projectId,
    },
  });

  if (!task) {
    throw new Error("Task not found.");
  }

  return task;
}

async function getDefaultRunnableTask(projectId: string) {
  const tasks = await prisma.task.findMany({
    where: {
      projectId,
      status: { in: ["IN_PROGRESS", "TODO", "BLOCKED"] },
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    tasks.find((task) => task.status === "IN_PROGRESS") ??
    tasks.find((task) => task.status === "TODO") ??
    tasks.find((task) => task.status === "BLOCKED") ??
    null
  );
}

export function formatRunDuration(run: AgentRun) {
  if (!run.startedAt || !run.completedAt) {
    return "No duration";
  }

  const durationMs = run.completedAt.getTime() - run.startedAt.getTime();

  if (durationMs < 1000) {
    return `${durationMs}ms`;
  }

  return `${(durationMs / 1000).toFixed(1)}s`;
}

export const agentServiceTestHooks = {
  getActiveAgentRunWhere,
  hasWindowsCodexProcessForWorkspace,
  createAgentEnvironment,
  resolveAgentProxy,
  ACTIVE_PROCESS_GRACE_MS,
  CODEX_CLI_TIMEOUT_MS,
  STALE_RUN_TIMEOUT_MS,
};
