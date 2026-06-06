import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Project } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { getProject } from "@/lib/projects/project-service";

export const TOOL_RUN_STATUSES = {
  PASSED: "PASSED",
  FAILED: "FAILED",
  PARTIAL: "PARTIAL",
} as const;

export const TOOL_ADAPTER_IDS = {
  FILESYSTEM: "filesystem",
  TERMINAL: "terminal",
  GITHUB: "github",
} as const;

type ToolRunStatus =
  (typeof TOOL_RUN_STATUSES)[keyof typeof TOOL_RUN_STATUSES];

type ToolAdapter = {
  id: string;
  label: string;
  description: string;
  capabilities: string[];
  run: (project: Project) => Promise<ToolExecutionResult>;
};

type ToolExecutionResult = {
  status: ToolRunStatus;
  command: string | null;
  output: string;
  durationMs: number;
};

const TOOL_TIMEOUT_MS = 30 * 1000;

export function listToolAdapters() {
  return TOOL_ADAPTERS.map(({ id, label, description, capabilities }) => ({
    id,
    label,
    description,
    capabilities,
  }));
}

export async function listToolRuns(projectId: string) {
  return prisma.toolRun.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
}

export async function runProjectTools(
  projectId: string,
  options: { toolId?: string | null } = {},
) {
  const project = await getProject(projectId);

  if (!project) {
    throw new Error("Project not found.");
  }

  const adapters = resolveAdapters(options.toolId);
  const results = [];

  for (const adapter of adapters) {
    const result = await adapter.run(project);
    results.push(
      await prisma.toolRun.create({
        data: {
          projectId,
          toolId: adapter.id,
          status: result.status,
          command: result.command,
          output: result.output,
          durationMs: result.durationMs,
        },
      }),
    );
  }

  return results;
}

export async function getToolHealth(projectId: string) {
  const runs = await listToolRuns(projectId);
  const latestByTool = new Map<string, (typeof runs)[number]>();

  for (const run of runs) {
    if (!latestByTool.has(run.toolId)) {
      latestByTool.set(run.toolId, run);
    }
  }

  return listToolAdapters().map((adapter) => ({
    ...adapter,
    latestRun: latestByTool.get(adapter.id) ?? null,
  }));
}

const TOOL_ADAPTERS: ToolAdapter[] = [
  {
    id: TOOL_ADAPTER_IDS.FILESYSTEM,
    label: "Filesystem",
    description: "Checks project workspace access and key Agent OS folders.",
    capabilities: ["read workspace", "inspect folders", "resolve paths"],
    run: runFilesystemTool,
  },
  {
    id: TOOL_ADAPTER_IDS.TERMINAL,
    label: "Terminal",
    description: "Checks shell execution and git status in the workspace.",
    capabilities: ["run commands", "capture output", "git status"],
    run: runTerminalTool,
  },
  {
    id: TOOL_ADAPTER_IDS.GITHUB,
    label: "GitHub",
    description: "Checks repository URL, git remote, and GitHub repository metadata.",
    capabilities: ["detect repo URL", "inspect git remote", "read repository metadata"],
    run: runGithubTool,
  },
];

async function runFilesystemTool(project: Project) {
  const startedAt = Date.now();
  const workspace = await getWorkspace(project);

  if (!workspace) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "fs.stat repoPath",
      output: "Filesystem check failed: project repoPath is not configured or is not a valid directory.",
      durationMs: Date.now() - startedAt,
    };
  }

  const entries = await fs.readdir(workspace, { withFileTypes: true });
  const names = entries
    .slice(0, 30)
    .map((entry) => `${entry.isDirectory() ? "dir " : "file"} ${entry.name}`);
  const brainExists = await exists(path.join(workspace, "brain"));
  const agentExists = await exists(path.join(workspace, ".agent"));

  return {
    status: TOOL_RUN_STATUSES.PASSED,
    command: `fs.readdir ${workspace}`,
    output: [
      `Workspace: ${workspace}`,
      `brain/: ${brainExists ? "found" : "missing"}`,
      `.agent/: ${agentExists ? "found" : "missing"}`,
      "",
      "Root entries:",
      ...names,
    ].join("\n"),
    durationMs: Date.now() - startedAt,
  };
}

async function runTerminalTool(project: Project) {
  const startedAt = Date.now();
  const workspace = (await getWorkspace(project)) ?? os.homedir();
  const gitVersion = await runCommand("git --version", workspace);
  const gitStatus = project.repoPath
    ? await runCommand("git status --short", workspace)
    : {
        exitCode: 1,
        output: "Skipped git status: project repoPath is not configured.",
      };
  const status =
    gitVersion.exitCode === 0 && gitStatus.exitCode === 0
      ? TOOL_RUN_STATUSES.PASSED
      : gitVersion.exitCode === 0
        ? TOOL_RUN_STATUSES.PARTIAL
        : TOOL_RUN_STATUSES.FAILED;

  return {
    status,
    command: "git --version && git status --short",
    output: [
      `Shell workspace: ${workspace}`,
      "",
      "## git --version",
      formatCommandOutput(gitVersion),
      "",
      "## git status --short",
      formatCommandOutput(gitStatus),
    ].join("\n"),
    durationMs: Date.now() - startedAt,
  };
}

async function runGithubTool(project: Project) {
  const startedAt = Date.now();
  const authResult = await fetchGitHubAuthStatus();
  const workspace = await getWorkspace(project);
  const remote = workspace
    ? await runCommand("git remote get-url origin", workspace)
    : {
        exitCode: 1,
        output: "Skipped git remote: project repoPath is not configured.",
      };
  const configuredUrl = optionalText(project.githubRepoUrl);
  const remoteUrl = remote.exitCode === 0 ? optionalText(remote.output) : null;
  const detectedUrl = configuredUrl ?? remoteUrl;
  const source = configuredUrl ? "project.githubRepoUrl" : "git remote origin";

  if (!detectedUrl) {
    return {
      status: TOOL_RUN_STATUSES.PARTIAL,
      command: "git remote get-url origin",
      output: [
        "GitHub adapter is installed, but no GitHub URL is configured yet.",
        "",
        "## GitHub Auth",
        authResult.output,
        "",
        `Project githubRepoUrl: ${configuredUrl ?? "not set"}`,
        "Git remote origin:",
        formatCommandOutput(remote),
      ].join("\n"),
      durationMs: Date.now() - startedAt,
    };
  }

  const repository = parseGitHubRepoUrl(detectedUrl);

  if (!repository) {
    return {
      status: TOOL_RUN_STATUSES.PARTIAL,
      command: "project.githubRepoUrl || git remote get-url origin",
      output: [
        "GitHub adapter found a repository URL, but it is not a supported github.com URL.",
        "",
        `Detected URL: ${detectedUrl}`,
        `Source: ${source}`,
        "",
        "Supported formats include https://github.com/owner/repo and git@github.com:owner/repo.git.",
      ].join("\n"),
      durationMs: Date.now() - startedAt,
    };
  }

  const apiResult = await fetchGitHubRepository(repository);
  const status = apiResult.ok && (!authResult.configured || authResult.ok)
    ? TOOL_RUN_STATUSES.PASSED
    : TOOL_RUN_STATUSES.PARTIAL;

  return {
    status,
    command: "project.githubRepoUrl || git remote get-url origin && GET /repos/{owner}/{repo}",
    output: [
      `GitHub URL: https://github.com/${repository.owner}/${repository.repo}`,
      `Source: ${source}`,
      `Repository: ${repository.owner}/${repository.repo}`,
      "",
      "## GitHub Auth",
      authResult.output,
      "",
      "## GitHub API",
      apiResult.output,
      "",
      "Write operations such as branch creation, commits, and PR creation are not enabled in this V1 adapter.",
    ].join("\n"),
    durationMs: Date.now() - startedAt,
  };
}

async function fetchGitHubAuthStatus() {
  const token = getGithubToken();

  if (!token) {
    return {
      configured: false,
      ok: false,
      output: [
        "Token: not configured",
        "Set GITHUB_TOKEN or GH_TOKEN in the local environment to enable private repo access and future GitHub write operations.",
      ].join("\n"),
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TOOL_TIMEOUT_MS);

  try {
    const response = await fetch("https://api.github.com/user", {
      signal: controller.signal,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "agent-os-v1",
      },
    });
    const text = await response.text();
    const data = parseJsonObject(text);
    const scopes = response.headers.get("x-oauth-scopes") || "unknown";

    if (!response.ok) {
      return {
        configured: true,
        ok: false,
        output: [
          "Token: configured but invalid or insufficient",
          `GitHub /user failed: ${response.status} ${response.statusText}`,
          data?.message ? `Message: ${data.message}` : text.slice(0, 500),
        ]
          .filter(Boolean)
          .join("\n"),
      };
    }

    return {
      configured: true,
      ok: true,
      output: [
        "Token: configured",
        `Authenticated as: ${String(data?.login ?? "unknown")}`,
        `Token scopes: ${scopes}`,
      ].join("\n"),
    };
  } catch (error) {
    return {
      configured: true,
      ok: false,
      output:
        error instanceof Error
          ? `Token: configured but auth check failed: ${error.message}`
          : "Token: configured but auth check failed.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function parseGitHubRepoUrl(value: string) {
  const trimmed = optionalText(value);

  if (!trimmed) {
    return null;
  }

  const sshMatch = /^git@github\.com:([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(
    trimmed,
  );

  if (sshMatch) {
    return {
      owner: sshMatch[1],
      repo: sshMatch[2],
    };
  }

  const shorthandMatch = /^([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(trimmed);

  if (shorthandMatch && !trimmed.includes("://")) {
    return {
      owner: shorthandMatch[1],
      repo: shorthandMatch[2],
    };
  }

  try {
    const url = new URL(trimmed);

    if (url.hostname.toLowerCase() !== "github.com") {
      return null;
    }

    const [owner, repo] = url.pathname
      .replace(/^\/+|\/+$/g, "")
      .split("/")
      .map((segment) => segment.trim())
      .filter(Boolean);

    if (!owner || !repo) {
      return null;
    }

    return {
      owner,
      repo: repo.replace(/\.git$/i, ""),
    };
  } catch {
    return null;
  }
}

async function fetchGitHubRepository(repository: { owner: string; repo: string }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TOOL_TIMEOUT_MS);
  const token = getGithubToken();

  try {
    const response = await fetch(
      `https://api.github.com/repos/${repository.owner}/${repository.repo}`,
      {
        signal: controller.signal,
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "agent-os-v1",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      },
    );
    const text = await response.text();
    const data = parseJsonObject(text);

    if (!response.ok) {
      return {
        ok: false,
        output: [
          `GitHub API request failed: ${response.status} ${response.statusText}`,
          data?.message ? `Message: ${data.message}` : text.slice(0, 500),
        ]
          .filter(Boolean)
          .join("\n"),
      };
    }

    return {
      ok: true,
      output: [
        `Name: ${String(data?.full_name ?? `${repository.owner}/${repository.repo}`)}`,
        `Private: ${String(data?.private ?? "unknown")}`,
        `Default branch: ${String(data?.default_branch ?? "unknown")}`,
        `Open issues: ${String(data?.open_issues_count ?? "unknown")}`,
        `Updated: ${String(data?.updated_at ?? "unknown")}`,
      ].join("\n"),
    };
  } catch (error) {
    return {
      ok: false,
      output:
        error instanceof Error
          ? `GitHub API request failed: ${error.message}`
          : "GitHub API request failed.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

function parseJsonObject(value: string) {
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function getGithubToken() {
  return optionalText(process.env.GITHUB_TOKEN) ?? optionalText(process.env.GH_TOKEN);
}

function resolveAdapters(toolId?: string | null) {
  const requestedToolId = optionalText(toolId);

  if (!requestedToolId || requestedToolId === "all") {
    return TOOL_ADAPTERS;
  }

  const adapter = TOOL_ADAPTERS.find((tool) => tool.id === requestedToolId);

  if (!adapter) {
    throw new Error("Tool adapter not found.");
  }

  return [adapter];
}

async function getWorkspace(project: Project) {
  const repoPath = optionalText(project.repoPath);

  if (!repoPath) {
    return null;
  }

  const absolutePath = path.resolve(repoPath);
  const stats = await fs.stat(absolutePath).catch(() => null);

  return stats?.isDirectory() ? absolutePath : null;
}

function runCommand(command: string, cwd: string) {
  return new Promise<{ exitCode: number | null; output: string }>((resolve) => {
    const child = spawn(command, [], {
      cwd,
      shell: true,
      windowsHide: true,
    });
    let output = "";
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      child.kill();
      resolve({
        exitCode: 1,
        output: `${output}\n\n[Command timed out after ${TOOL_TIMEOUT_MS / 1000}s]`,
      });
    }, TOOL_TIMEOUT_MS);

    child.stdout.on("data", (data: Buffer) => {
      output += data.toString();
    });

    child.stderr.on("data", (data: Buffer) => {
      output += data.toString();
    });

    child.on("error", (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve({ exitCode: 1, output: error.message });
    });

    child.on("close", (exitCode) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      resolve({ exitCode, output });
    });
  });
}

async function exists(filePath: string) {
  return fs
    .access(filePath)
    .then(() => true)
    .catch(() => false);
}

function formatCommandOutput(result: { exitCode: number | null; output: string }) {
  const output = result.output.trim() || "No output.";

  if (result.exitCode === 0) {
    return output;
  }

  return `${output}\n(exit ${result.exitCode ?? "unknown"})`;
}

function optionalText(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}
