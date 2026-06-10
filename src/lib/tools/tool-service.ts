import { spawn } from "node:child_process";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Project } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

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

export type GitHubPublishInput = {
  branchName?: string | null;
  commitMessage?: string | null;
  prTitle?: string | null;
  prBody?: string | null;
  baseBranch?: string | null;
  draft?: boolean | null;
  confirm?: boolean | null;
};

export type GitHubPublishPreview = {
  workspace: string | null;
  repository: { owner: string; repo: string } | null;
  tokenConfigured: boolean;
  currentBranch: string | null;
  baseBranch: string;
  suggestedBranch: string;
  suggestedCommitMessage: string;
  suggestedPrTitle: string;
  suggestedPrBody: string;
  changeCount: number;
  changes: string[];
  excludedChangeCount: number;
  excludedChanges: string[];
  ready: boolean;
  blockers: string[];
  steps: string[];
};

const TOOL_TIMEOUT_MS = 30 * 1000;
const MAX_CHANGE_PREVIEW_ITEMS = 80;
const PUBLISH_EXCLUDED_PATH_PREFIXES = [
  ".agent/",
  ".agent-os/",
  ".idea/",
  ".next/",
  ".turbo/",
  "node_modules/",
  "coverage/",
  "dist/",
  "build/",
];
const PUBLISH_EXCLUDED_PATHS = new Set([
  ".env",
  ".env.local",
  ".env.development",
  ".env.production",
  "tsconfig.tsbuildinfo",
]);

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

export async function getGitHubPublishPreview(
  projectId: string,
): Promise<GitHubPublishPreview> {
  const project = await getProject(projectId);

  if (!project) {
    throw new Error("Project not found.");
  }

  const workspace = await getWorkspace(project);
  const tokenConfigured = Boolean(getGithubToken());
  const suggestedBranch = `agent-os/${project.slug}`;
  const suggestedCommitMessage = `Publish Agent OS changes for ${project.name}`;
  const suggestedPrBody = renderDefaultPullRequestBody(project.name);
  const blockers: string[] = [];
  let repository: { owner: string; repo: string } | null = null;
  let currentBranch: string | null = null;
  let baseBranch = "main";
  let changes: string[] = [];
  let excludedChanges: string[] = [];

  if (!workspace) {
    blockers.push("项目没有配置有效的本地仓库路径。");
  } else {
    repository = await resolveGitHubRepository(project, workspace);
    currentBranch = await getCurrentGitBranch(workspace);
    baseBranch = (await detectLocalDefaultBranch(workspace)) ?? "main";
    const publishableChanges = await listPublishableChanges(workspace);
    changes = publishableChanges.included.map((change) => change.line);
    excludedChanges = publishableChanges.excluded.map((change) => change.line);
  }

  if (!repository) {
    blockers.push("没有找到支持的 github.com 仓库地址。");
  }

  if (!tokenConfigured) {
    blockers.push("没有配置 GITHUB_TOKEN 或 GH_TOKEN。");
  }

  if (!changes.length) {
    blockers.push("没有找到可提交的本地可发布改动。");
  }

  return {
    workspace,
    repository,
    tokenConfigured,
    currentBranch,
    baseBranch,
    suggestedBranch,
    suggestedCommitMessage,
    suggestedPrTitle: suggestedCommitMessage,
    suggestedPrBody,
    changeCount: changes.length,
    changes,
    excludedChangeCount: excludedChanges.length,
    excludedChanges,
    ready: blockers.length === 0,
    blockers,
    steps: [
      "创建或切换到发布分支。",
      "只 stage 已审查的可发布文件。",
      "使用下方提交信息创建一个 commit。",
      "使用本地 token 将分支推送到 GitHub。",
      "向选定的目标分支打开 Pull Request。",
    ],
  };
}

function renderDefaultPullRequestBody(projectName: string) {
  return [
    "## Summary",
    "",
    `- 发布 ${projectName} 的本地 Agent OS 改动。`,
    "- 将当前工作区改动沉淀为可 review 的 Pull Request。",
    "",
    "## Validation",
    "",
    "- 检查 Agent OS 工具运行输出。",
    "- 合并前按需运行项目 Eval 检查。",
  ].join("\n");
}

export async function publishProjectToGitHub(
  projectId: string,
  input: GitHubPublishInput = {},
) {
  const project = await getProject(projectId);

  if (!project) {
    throw new Error("Project not found.");
  }

  const result = await publishGitHubChanges(project, input);

  return prisma.toolRun.create({
    data: {
      projectId,
      toolId: TOOL_ADAPTER_IDS.GITHUB,
      status: result.status,
      command: result.command,
      output: result.output,
      durationMs: result.durationMs,
    },
  });
}

const TOOL_ADAPTERS: ToolAdapter[] = [
  {
    id: TOOL_ADAPTER_IDS.FILESYSTEM,
    label: "文件系统",
    description: "检查项目工作区访问权限和关键 Agent OS 目录。",
    capabilities: ["读取工作区", "检查目录", "解析路径"],
    run: runFilesystemTool,
  },
  {
    id: TOOL_ADAPTER_IDS.TERMINAL,
    label: "终端",
    description: "检查工作区内的 shell 执行能力和 git 状态。",
    capabilities: ["运行命令", "捕获输出", "git 状态"],
    run: runTerminalTool,
  },
  {
    id: TOOL_ADAPTER_IDS.GITHUB,
    label: "GitHub",
    description: "检查仓库元数据，并发布分支、提交、推送和 Pull Request。",
    capabilities: [
      "检测仓库地址",
      "检查 git remote",
      "读取仓库元数据",
      "创建分支",
      "提交改动",
      "推送分支",
      "创建 Pull Request",
    ],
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
        "## GitHub Auth",
        authResult.output,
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
      "Write operations are enabled through the GitHub Publish workflow. Configure GITHUB_TOKEN or GH_TOKEN with contents write and pull requests write permissions.",
    ].join("\n"),
    durationMs: Date.now() - startedAt,
  };
}

async function publishGitHubChanges(
  project: Project,
  input: GitHubPublishInput,
): Promise<ToolExecutionResult> {
  const startedAt = Date.now();
  const workspace = await getWorkspace(project);
  const steps: string[] = [];

  if (!input.confirm) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "github publish",
      output: "GitHub publish blocked: explicit confirmation is required.",
      durationMs: Date.now() - startedAt,
    };
  }

  if (!workspace) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "fs.stat repoPath",
      output: "GitHub publish failed: project repoPath is not configured or is not a valid directory.",
      durationMs: Date.now() - startedAt,
    };
  }

  const token = getGithubToken();

  if (!token) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "github publish",
      output: "GitHub publish failed: set GITHUB_TOKEN or GH_TOKEN before pushing and creating pull requests.",
      durationMs: Date.now() - startedAt,
    };
  }

  const repository = await resolveGitHubRepository(project, workspace);

  if (!repository) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "project.githubRepoUrl || git remote get-url origin",
      output: "GitHub publish failed: no supported github.com repository URL was found.",
      durationMs: Date.now() - startedAt,
    };
  }

  const gitProbe = await runGit(["rev-parse", "--is-inside-work-tree"], workspace);
  steps.push(formatGitStep(gitProbe));

  if (gitProbe.exitCode !== 0) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "git rev-parse --is-inside-work-tree",
      output: steps.join("\n\n"),
      durationMs: Date.now() - startedAt,
    };
  }

  let branchName: string;

  try {
    branchName = normalizeGitHubBranchName(
      input.branchName || createDefaultBranchName(),
    );
  } catch (error) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "github publish",
      output:
        error instanceof Error
          ? `GitHub publish failed: ${error.message}`
          : "GitHub publish failed: invalid branch name.",
      durationMs: Date.now() - startedAt,
    };
  }
  const baseBranch =
    optionalText(input.baseBranch) ??
    (await detectDefaultBranch(workspace, repository)) ??
    "main";
  const commitMessage =
    optionalText(input.commitMessage) ?? `Publish ${branchName}`;
  const prTitle = optionalText(input.prTitle) ?? commitMessage;
  const prBody =
    optionalText(input.prBody) ??
    renderDefaultPullRequestBody(project.name);

  const checkout = await checkoutPublishBranch(workspace, branchName);
  steps.push(...checkout.map(formatGitStep));

  const statusBeforeAdd = await runGit(["status", "--porcelain"], workspace);
  steps.push(formatGitStep(statusBeforeAdd));

  if (!statusBeforeAdd.output.trim()) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "git status --porcelain",
      output: [
        ...steps,
        "GitHub publish failed: no local changes were found to commit.",
      ].join("\n\n"),
      durationMs: Date.now() - startedAt,
    };
  }

  const publishableChanges = await listPublishableChanges(workspace);
  const publishablePaths = publishableChanges.included.map(
    (change) => change.path,
  );
  const excludedLines = publishableChanges.excluded.map((change) => change.line);

  if (!publishablePaths.length) {
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "git status --short",
      output: [
        ...steps,
        "GitHub publish failed: no publishable local changes were found to commit.",
        excludedLines.length
          ? `Excluded changes:\n${excludedLines.join("\n")}`
          : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
      durationMs: Date.now() - startedAt,
    };
  }

  if (excludedLines.length) {
    steps.push(
      [
        "## Publish Exclusions",
        "The following changes were not staged:",
        ...excludedLines,
      ].join("\n"),
    );
  }

  const add = await runGit(["add", "--", ...publishablePaths], workspace);
  steps.push(formatGitStep(add));

  if (add.exitCode !== 0) {
    return createPublishFailure(steps, startedAt);
  }

  const stagedCheck = await runGit(["diff", "--cached", "--quiet"], workspace);

  if (stagedCheck.exitCode === 0) {
    steps.push(formatGitStep(stagedCheck));
    return {
      status: TOOL_RUN_STATUSES.FAILED,
      command: "git diff --cached --quiet",
      output: [
        ...steps,
        "GitHub publish failed: changes were found, but nothing was staged for commit.",
      ].join("\n\n"),
      durationMs: Date.now() - startedAt,
    };
  }

  const commit = await runGit(["commit", "-m", commitMessage], workspace);
  steps.push(formatGitStep(commit));

  if (commit.exitCode !== 0) {
    return createPublishFailure(steps, startedAt);
  }

  const headSha = await runGit(["rev-parse", "HEAD"], workspace);
  steps.push(formatGitStep(headSha));

  if (headSha.exitCode !== 0) {
    return createPublishFailure(steps, startedAt);
  }

  const push = await pushGitHubBranch(workspace, repository, branchName, token);
  steps.push(formatGitStep(push));

  if (push.exitCode !== 0) {
    return createPublishFailure(steps, startedAt);
  }

  const pullRequest = await createGitHubPullRequest(
    repository,
    {
      title: prTitle,
      head: branchName,
      base: baseBranch,
      body: prBody,
      draft: Boolean(input.draft),
    },
    token,
  );
  steps.push(
    [
      "## GitHub API",
      "POST /repos/{owner}/{repo}/pulls",
      pullRequest.output,
    ].join("\n"),
  );

  return {
    status: pullRequest.ok ? TOOL_RUN_STATUSES.PASSED : TOOL_RUN_STATUSES.FAILED,
    command: "git checkout -b <branch> && git add -- <reviewed-files> && git commit && git push && POST /repos/{owner}/{repo}/pulls",
    output: [
      `Repository: ${repository.owner}/${repository.repo}`,
      `Branch: ${branchName}`,
      `Base: ${baseBranch}`,
      `Commit: ${headSha.output.trim()}`,
      "",
      ...steps,
    ].join("\n\n"),
    durationMs: Date.now() - startedAt,
  };
}

async function checkoutPublishBranch(workspace: string, branchName: string) {
  const currentBranch = await runGit(
    ["rev-parse", "--abbrev-ref", "HEAD"],
    workspace,
  );

  if (currentBranch.output.trim() === branchName) {
    return [currentBranch];
  }

  const branchExists = await runGit(
    ["show-ref", "--verify", "--quiet", `refs/heads/${branchName}`],
    workspace,
  );
  const checkout = await runGit(
    branchExists.exitCode === 0
      ? ["checkout", branchName]
      : ["checkout", "-b", branchName],
    workspace,
  );

  return [currentBranch, branchExists, checkout];
}

async function pushGitHubBranch(
  workspace: string,
  repository: { owner: string; repo: string },
  branchName: string,
  token: string,
) {
  const authHeader = Buffer.from(`x-access-token:${token}`).toString("base64");

  return runGit(
    [
      "-c",
      "http.proxy=http://127.0.0.1:10808",
      "-c",
      "https.proxy=http://127.0.0.1:10808",
      "-c",
      `http.https://github.com/.extraheader=AUTHORIZATION: basic ${authHeader}`,
      "push",
      "-u",
      `https://github.com/${repository.owner}/${repository.repo}.git`,
      branchName,
    ],
    workspace,
  );
}

async function createGitHubPullRequest(
  repository: { owner: string; repo: string },
  input: {
    title: string;
    head: string;
    base: string;
    body: string;
    draft: boolean;
  },
  token: string,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TOOL_TIMEOUT_MS);

  try {
    const response = await fetch(
      `https://api.github.com/repos/${repository.owner}/${repository.repo}/pulls`,
      {
        method: "POST",
        signal: controller.signal,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "User-Agent": "agent-os-v1",
        },
        body: JSON.stringify(input),
      },
    );
    const text = await response.text();
    const data = parseJsonObject(text);

    if (!response.ok) {
      const existingPullRequest = await findExistingGitHubPullRequest(
        repository,
        input,
        token,
      );

      if (response.status === 422 && existingPullRequest.ok) {
        return existingPullRequest;
      }

      return {
        ok: false,
        output: [
          `GitHub PR request failed: ${response.status} ${response.statusText}`,
          data?.message ? `Message: ${data.message}` : text.slice(0, 500),
        ]
          .filter(Boolean)
          .join("\n"),
      };
    }

    return {
      ok: true,
      output: [
        `Pull request: ${String(data?.html_url ?? "created")}`,
        `Number: ${String(data?.number ?? "unknown")}`,
        `State: ${String(data?.state ?? "unknown")}`,
      ].join("\n"),
    };
  } catch (error) {
    return {
      ok: false,
      output:
        error instanceof Error
          ? `GitHub PR request failed: ${error.message}`
          : "GitHub PR request failed.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function findExistingGitHubPullRequest(
  repository: { owner: string; repo: string },
  input: {
    head: string;
    base: string;
  },
  token: string,
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), TOOL_TIMEOUT_MS);
  const searchParams = new URLSearchParams({
    state: "open",
    head: `${repository.owner}:${input.head}`,
    base: input.base,
  });

  try {
    const response = await fetch(
      `https://api.github.com/repos/${repository.owner}/${repository.repo}/pulls?${searchParams}`,
      {
        signal: controller.signal,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "User-Agent": "agent-os-v1",
        },
      },
    );
    const text = await response.text();
    const data = parseJsonArray(text);
    const pullRequest = data?.[0];

    if (!response.ok || !pullRequest) {
      return {
        ok: false,
        output: "No reusable open pull request was found.",
      };
    }

    return {
      ok: true,
      output: [
        "Pull request already exists; reused the open PR for this branch.",
        `Pull request: ${String(pullRequest.html_url ?? "unknown")}`,
        `Number: ${String(pullRequest.number ?? "unknown")}`,
        `State: ${String(pullRequest.state ?? "unknown")}`,
      ].join("\n"),
    };
  } catch (error) {
    return {
      ok: false,
      output:
        error instanceof Error
          ? `Existing PR lookup failed: ${error.message}`
          : "Existing PR lookup failed.",
    };
  } finally {
    clearTimeout(timeout);
  }
}

function createPublishFailure(
  steps: string[],
  startedAt: number,
): ToolExecutionResult {
  return {
    status: TOOL_RUN_STATUSES.FAILED,
    command: "github publish",
    output: steps.join("\n\n"),
    durationMs: Date.now() - startedAt,
  };
}

async function resolveGitHubRepository(project: Project, workspace: string) {
  const configuredUrl = optionalText(project.githubRepoUrl);
  const remote = await runCommand("git remote get-url origin", workspace);
  const remoteUrl = remote.exitCode === 0 ? optionalText(remote.output) : null;
  const detectedUrl = configuredUrl ?? remoteUrl;

  return detectedUrl ? parseGitHubRepoUrl(detectedUrl) : null;
}

async function getCurrentGitBranch(workspace: string) {
  const branch = await runGit(["rev-parse", "--abbrev-ref", "HEAD"], workspace);

  if (branch.exitCode !== 0) {
    return null;
  }

  return branch.output.trim() || null;
}

async function detectLocalDefaultBranch(workspace: string) {
  const remoteHead = await runGit(
    ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
    workspace,
  );

  if (remoteHead.exitCode === 0) {
    return remoteHead.output.trim().replace(/^origin\//, "") || null;
  }

  for (const branch of ["main", "master"]) {
    const result = await runGit(
      ["show-ref", "--verify", "--quiet", `refs/heads/${branch}`],
      workspace,
    );

    if (result.exitCode === 0) {
      return branch;
    }
  }

  return null;
}

async function listPublishableChanges(workspace: string) {
  const status = await runGit(["status", "--short"], workspace);

  if (status.exitCode !== 0) {
    return {
      included: [],
      excluded: [],
    };
  }

  const { included, excluded } = splitPublishableChangesFromStatus(status.output);

  return {
    included: included.slice(0, MAX_CHANGE_PREVIEW_ITEMS),
    excluded: excluded.slice(0, MAX_CHANGE_PREVIEW_ITEMS),
  };
}

type PublishChange = {
  line: string;
  path: string;
};

function parseStatusLine(line: string): PublishChange | null {
  const trimmedLine = line.trimEnd();

  if (!trimmedLine) {
    return null;
  }

  const statusPath = trimmedLine.slice(3).trim();
  const path = statusPath.includes(" -> ")
    ? statusPath.split(" -> ").at(-1)?.trim()
    : statusPath;

  if (!path) {
    return null;
  }

  return {
    line: trimmedLine,
    path: path.replaceAll("\\", "/"),
  };
}

export function splitPublishableChangesFromStatus(statusOutput: string) {
  const changes = statusOutput
    .split(/\r?\n/)
    .map(parseStatusLine)
    .filter((change): change is PublishChange => Boolean(change));
  const included: PublishChange[] = [];
  const excluded: PublishChange[] = [];

  for (const change of changes) {
    if (isExcludedPublishPath(change.path)) {
      excluded.push(change);
    } else {
      included.push(change);
    }
  }

  return { included, excluded };
}

export function isExcludedPublishPath(filePath: string) {
  const normalizedPath = filePath.replaceAll("\\", "/");

  return (
    PUBLISH_EXCLUDED_PATHS.has(normalizedPath) ||
    PUBLISH_EXCLUDED_PATH_PREFIXES.some((prefix) =>
      normalizedPath.startsWith(prefix),
    )
  );
}

async function detectDefaultBranch(
  workspace: string,
  repository: { owner: string; repo: string },
) {
  const repositoryResult = await fetchGitHubRepository(repository);
  const defaultBranchMatch = /^Default branch:\s*(.+)$/m.exec(
    repositoryResult.output,
  );

  if (repositoryResult.ok && defaultBranchMatch?.[1]) {
    return defaultBranchMatch[1].trim();
  }

  const remoteHead = await runGit(
    ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
    workspace,
  );

  if (remoteHead.exitCode === 0) {
    return remoteHead.output.trim().replace(/^origin\//, "") || null;
  }

  return null;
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

  const sshMatch = /^git@github\.com:\/?([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/i.exec(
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

export function normalizeGitHubBranchName(value: string) {
  const branchName = value.trim();

  if (!branchName) {
    throw new Error("GitHub branch name is required.");
  }

  if (
    branchName.startsWith("/") ||
    branchName.endsWith("/") ||
    branchName.endsWith(".") ||
    branchName.endsWith(".lock") ||
    branchName.includes("..") ||
    branchName.includes("@{") ||
    branchName.includes("\\") ||
    !/^[A-Za-z0-9._/-]+$/.test(branchName)
  ) {
    throw new Error("GitHub branch name is invalid.");
  }

  return branchName;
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

function parseJsonArray(value: string) {
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : null;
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

function runGit(args: string[], cwd: string) {
  return new Promise<{
    command: string;
    exitCode: number | null;
    output: string;
  }>((resolve) => {
    const child = spawn("git", args, {
      cwd,
      shell: false,
      windowsHide: true,
    });
    let output = "";
    let settled = false;
    const timeout = setTimeout(() => {
      settled = true;
      child.kill();
      resolve({
        command: formatGitCommand(args),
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
      resolve({
        command: formatGitCommand(args),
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
        command: formatGitCommand(args),
        exitCode,
        output,
      });
    });
  });
}

function formatGitCommand(args: string[]) {
  return `git ${args.map(formatGitArg).join(" ")}`;
}

function formatGitArg(value: string) {
  const redacted = value.replace(
    /AUTHORIZATION:\s+(basic|bearer)\s+\S+/i,
    "AUTHORIZATION: $1 [redacted]",
  );

  if (/^[a-zA-Z0-9._:/\\=-]+$/.test(redacted)) {
    return redacted;
  }

  return JSON.stringify(redacted);
}

function formatGitStep(result: {
  command: string;
  exitCode: number | null;
  output: string;
}) {
  return [
    `## ${result.command}`,
    result.output.trim() || "No output.",
    result.exitCode === 0 ? "" : `(exit ${result.exitCode ?? "unknown"})`,
  ]
    .filter(Boolean)
    .join("\n");
}

function createDefaultBranchName() {
  const timestamp = new Date()
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}Z$/, "");

  return `agent-os/${timestamp}`;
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

function getProject(projectId: string) {
  return prisma.project.findUnique({ where: { id: projectId } });
}
