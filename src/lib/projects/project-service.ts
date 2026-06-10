import { promises as fs } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export type ProjectFormInput = {
  name: string;
  description?: string | null;
  repoPath?: string | null;
  githubRepoUrl?: string | null;
  parentFolder?: string | null;
  createLocalWorkspace?: boolean;
  createGithubRepository?: boolean;
  status?: string | null;
};

const ACTIVE_STATUS = "ACTIVE";
const ARCHIVED_STATUS = "ARCHIVED";
const VALID_STATUSES = new Set([ACTIVE_STATUS, ARCHIVED_STATUS]);
const DEFAULT_PROJECT_PARENT = "F:\\";
const CREATED_WORKSPACE_MARKER = path.join(".agent", "created-workspace.json");
const PROJECT_GIT_TIMEOUT_MS = 30 * 1000;
const GITHUB_API_TIMEOUT_MS = 30 * 1000;
const execFileAsync = promisify(execFile);

export function normalizeProjectInput(input: ProjectFormInput) {
  const name = input.name.trim();

  if (!name) {
    throw new Error("Project name is required.");
  }

  const status = input.status?.trim().toUpperCase() || ACTIVE_STATUS;

  if (!VALID_STATUSES.has(status)) {
    throw new Error("Project status is invalid.");
  }

  return {
    name,
    description: optionalText(input.description),
    repoPath: optionalText(input.repoPath),
    githubRepoUrl: optionalText(input.githubRepoUrl),
    status,
  };
}

export async function listProjects() {
  return prisma.project.findMany({
    orderBy: [{ updatedAt: "desc" }, { createdAt: "desc" }],
  });
}

export async function getProject(projectId: string) {
  return prisma.project.findUnique({
    where: { id: projectId },
  });
}

export async function createProject(input: ProjectFormInput) {
  const data = normalizeProjectInput(input);
  const slug = await createUniqueSlug(data.name);
  const createdLocalWorkspace = Boolean(input.createLocalWorkspace && !data.repoPath);
  const workspace = createdLocalWorkspace
    ? await createLocalWorkspace(slug, input.parentFolder)
    : data.repoPath;

  try {
    if (createdLocalWorkspace && workspace) {
      await removeProductIntakeState(workspace);
    }

    const githubRepoUrl =
      data.githubRepoUrl ??
      (input.createGithubRepository ? await createPublicGitHubRepository(slug) : null);

    if (workspace) {
      await initializeGitWorkspace(workspace, githubRepoUrl, {
        bootstrapMain: Boolean(input.createLocalWorkspace && input.createGithubRepository),
        projectName: data.name,
      });
    }

    return prisma.project.create({
      data: {
        ...data,
        repoPath: workspace,
        githubRepoUrl,
        slug,
      },
    });
  } catch (error) {
    if (createdLocalWorkspace && workspace) {
    await removeDirectoryWithRetry(workspace).catch(() => {});
    }

    throw error;
  }
}
export async function updateProject(projectId: string, input: ProjectFormInput) {
  const data = normalizeProjectInput(input);

  return prisma.project.update({
    where: { id: projectId },
    data,
  });
}

export async function deleteProject(projectId: string) {
  const existingProject = await prisma.project.findUnique({
    where: { id: projectId },
  });

  if (!existingProject) {
    throw new Error("Project not found.");
  }

  if (existingProject.githubRepoUrl && getGitHubToken()) {
    await deleteGitHubRepositoryByUrl(existingProject.githubRepoUrl);
  }

  const project = await prisma.project.delete({
    where: { id: projectId },
  });

  await removeFallbackProjectWorkspace(project.id);
  await removeProjectLocalArtifacts(project);

  return project;
}

export function projectSelect() {
  return {
    id: true,
    name: true,
    slug: true,
    description: true,
    repoPath: true,
    githubRepoUrl: true,
    brainRoot: true,
    agentRoot: true,
    status: true,
    createdAt: true,
    updatedAt: true,
  } satisfies Prisma.ProjectSelect;
}

async function createUniqueSlug(name: string) {
  const baseSlug = slugify(name) || "project";
  let slug = baseSlug;
  let suffix = 2;

  while (await prisma.project.findUnique({ where: { slug } })) {
    slug = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  return slug;
}

function slugify(value: string) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function optionalText(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

async function createLocalWorkspace(slug: string, parentFolder?: string | null) {
  const parent = path.resolve(
    /* turbopackIgnore: true */ optionalText(parentFolder) ??
      DEFAULT_PROJECT_PARENT,
  );
  const workspace = path.join(parent, slug);

  await fs.mkdir(workspace, { recursive: true });
  await fs.mkdir(path.join(workspace, ".agent"), { recursive: true });
  await fs.writeFile(
    path.join(workspace, CREATED_WORKSPACE_MARKER),
    JSON.stringify(
      {
        createdBy: "AgentOS",
        slug,
        createdAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    "utf8",
  );

  return workspace;
}

async function initializeGitWorkspace(
  workspace: string,
  githubRepoUrl?: string | null,
  options: { bootstrapMain?: boolean; projectName?: string } = {},
) {
  const gitDirectory = path.join(/* turbopackIgnore: true */ workspace, ".git");

  if (!(await exists(gitDirectory))) {
    await runGit(["init"], workspace);
  }

  if (!githubRepoUrl) {
    return;
  }

  const remotes = await runGit(["remote"], workspace);

  if (!remotes.split(/\r?\n/).includes("origin")) {
    await runGit(["remote", "add", "origin", githubRepoUrl], workspace);
  }

  if (options.bootstrapMain) {
    await bootstrapMainBranch(workspace, options.projectName ?? "Agent OS Project");
  }
}

async function bootstrapMainBranch(workspace: string, projectName: string) {
  const readmePath = path.join(workspace, "README.md");

  if (!(await exists(readmePath))) {
    await fs.writeFile(readmePath, `# ${projectName}\n\nCreated by Agent OS.\n`, "utf8");
  }

  await runGit(["checkout", "-B", "main"], workspace);
  await runGit(["add", "README.md"], workspace);

  const hasStagedChanges = await gitHasStagedChanges(workspace);

  if (hasStagedChanges) {
    await runGit(
      [
        "-c",
        "user.name=Agent OS",
        "-c",
        "user.email=agent-os@local",
        "commit",
        "-m",
        "Initialize project",
      ],
      workspace,
    );
  }

  await pushMainBranch(workspace);
}

async function createPublicGitHubRepository(slug: string) {
  const token = getGitHubToken();

  if (!token) {
    throw new Error("创建 GitHub 仓库需要先配置 GITHUB_TOKEN 或 GH_TOKEN。");
  }

  let lastError = "";

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const repoName = attempt === 0 ? slug : `${slug}-${attempt + 1}`;
    const response = await fetchWithTimeout("https://api.github.com/user/repos", {
      method: "POST",
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "agent-os-v1",
      },
      body: JSON.stringify({
        name: repoName,
        private: false,
        auto_init: false,
      }),
    });
    const text = await response.text();
    const data = parseJsonObject(text);

    if (!response.ok) {
      const details = formatGitHubError(response.status, response.statusText, data, text);

      if (isGitHubRepositoryNameConflict(data) && attempt < 5) {
        lastError = details;
        continue;
      }

      throw new Error(details);
    }

    const cloneUrl = data?.clone_url;

    if (typeof cloneUrl !== "string" || !cloneUrl) {
      throw new Error("已创建 GitHub 仓库，但响应中没有 clone_url。");
    }

    return cloneUrl;
  }

  throw new Error(
    `GitHub 公开仓库创建失败：仓库名冲突，已尝试自动换后缀仍失败。${lastError}`,
  );
}

function formatGitHubError(
  status: number,
  statusText: string,
  data: Record<string, unknown> | null,
  rawText: string,
) {
  const message = typeof data?.message === "string" ? data.message : rawText;
  const fieldErrors = Array.isArray(data?.errors)
    ? data.errors
        .map((item) => {
          if (!item || typeof item !== "object") {
            return String(item);
          }

          const error = item as Record<string, unknown>;
          return [error.resource, error.field, error.code, error.message]
            .filter(Boolean)
            .join("/");
        })
        .filter(Boolean)
        .join("; ")
    : "";
  const suffix = fieldErrors ? `；详情：${fieldErrors}` : "";

  return `GitHub 公开仓库创建失败：${status} ${statusText}，${message}${suffix}`;
}

function isGitHubRepositoryNameConflict(data: Record<string, unknown> | null) {
  if (!Array.isArray(data?.errors)) {
    return false;
  }

  return data.errors.some((item) => {
    if (!item || typeof item !== "object") {
      return false;
    }

    const error = item as Record<string, unknown>;
    return error.resource === "Repository" && error.field === "name";
  });
}

async function deleteGitHubRepositoryByUrl(githubRepoUrl: string) {
  const repo = parseGitHubRepositoryFullName(githubRepoUrl);

  if (!repo) {
    throw new Error(`无法从 GitHub URL 解析仓库名：${githubRepoUrl}`);
  }

  const token = getGitHubToken();

  if (!token) {
    throw new Error("删除 GitHub 仓库需要先配置 GITHUB_TOKEN 或 GH_TOKEN。");
  }

  const response = await fetchWithTimeout(`https://api.github.com/repos/${repo}`, {
    method: "DELETE",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "User-Agent": "agent-os-v1",
    },
  });

  if (response.status === 204 || response.status === 404) {
    return;
  }

  const text = await response.text();
  const data = parseJsonObject(text);

  throw new Error(formatGitHubDeleteError(response.status, response.statusText, data, text));
}

function parseGitHubRepositoryFullName(githubRepoUrl: string) {
  const trimmed = githubRepoUrl.trim();
  const sshMatch = trimmed.match(/^git@github\.com:([^/]+\/[^/]+?)(?:\.git)?$/);

  if (sshMatch?.[1]) {
    return sshMatch[1];
  }

  try {
    const url = new URL(trimmed);

    if (url.hostname !== "github.com") {
      return null;
    }

    const [owner, repo] = url.pathname
      .replace(/^\/+|\/+$/g, "")
      .replace(/\.git$/, "")
      .split("/");

    return owner && repo ? `${owner}/${repo}` : null;
  } catch {
    return null;
  }
}

function formatGitHubDeleteError(
  status: number,
  statusText: string,
  data: Record<string, unknown> | null,
  rawText: string,
) {
  const message = typeof data?.message === "string" ? data.message : rawText;

  return `GitHub 仓库删除失败：${status} ${statusText}，${message}`;
}

async function runGit(args: string[], cwd: string) {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    windowsHide: true,
    timeout: PROJECT_GIT_TIMEOUT_MS,
  });

  return stdout.trim();
}

async function gitHasStagedChanges(workspace: string) {
  try {
    await execFileAsync("git", ["diff", "--cached", "--quiet"], {
      cwd: workspace,
      windowsHide: true,
      timeout: PROJECT_GIT_TIMEOUT_MS,
    });
    return false;
  } catch {
    return true;
  }
}

async function pushMainBranch(workspace: string) {
  const token = getGitHubToken();

  if (!token) {
    return;
  }

  const authHeader = Buffer.from(`x-access-token:${token}`).toString("base64");

  try {
    await execFileAsync(
      "git",
      [
        "-c",
        "http.proxy=http://127.0.0.1:10808",
        "-c",
        "https.proxy=http://127.0.0.1:10808",
        "-c",
        `http.extraheader=AUTHORIZATION: basic ${authHeader}`,
        "push",
        "-u",
        "origin",
        "main",
      ],
      {
        cwd: workspace,
        windowsHide: true,
        timeout: PROJECT_GIT_TIMEOUT_MS,
      },
    );
  } catch (error) {
    const message =
      error instanceof Error
        ? redactSecret(error.message, authHeader)
        : "Unknown git push error.";

    throw new Error(`GitHub main 分支初始化推送失败：${message}`);
  }
}

function redactSecret(value: string, authHeader: string) {
  return value
    .replaceAll(authHeader, "[REDACTED_AUTH_HEADER]")
    .replace(/github_pat_[A-Za-z0-9_]+/g, "[REDACTED_GITHUB_TOKEN]")
    .replace(/ghp_[A-Za-z0-9_]+/g, "[REDACTED_GITHUB_TOKEN]");
}

async function fetchWithTimeout(url: string, init: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), GITHUB_API_TIMEOUT_MS);

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function exists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

function getGitHubToken() {
  return optionalText(process.env.GITHUB_TOKEN) ?? optionalText(process.env.GH_TOKEN);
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

async function removeFallbackProjectWorkspace(projectId: string) {
  const runtimeRoot = path.join(
    /* turbopackIgnore: true */ process.cwd(),
    ".agent-os",
    "projects",
  );
  const projectWorkspace = path.resolve(
    /* turbopackIgnore: true */ runtimeRoot,
    projectId,
  );

  if (
    projectWorkspace !== runtimeRoot &&
    projectWorkspace.startsWith(`${runtimeRoot}${path.sep}`)
  ) {
    await removeDirectoryWithRetry(projectWorkspace);
  }
}

async function removeProjectLocalArtifacts(project: {
  id: string;
  slug: string;
  repoPath: string | null;
}) {
  if (!project.repoPath) {
    return;
  }

  const workspace = path.resolve(project.repoPath);

  if (!(await directoryExists(workspace))) {
    return;
  }

  if (await isAgentOsCreatedWorkspace(workspace, project.slug)) {
    await removeDirectoryWithRetry(workspace);
    return;
  }

  await removeProductIntakeState(workspace);
}

async function isAgentOsCreatedWorkspace(workspace: string, slug: string) {
  if (await exists(path.join(workspace, CREATED_WORKSPACE_MARKER))) {
    return true;
  }

  const defaultParent = normalizeWorkspacePath(DEFAULT_PROJECT_PARENT);
  const expectedWorkspace = normalizeWorkspacePath(`${defaultParent}\\${slug}`);

  return normalizeWorkspacePath(workspace) === expectedWorkspace;
}

function normalizeWorkspacePath(value: string) {
  return value.replace(/[\\/]+$/g, "").replace(/\//g, "\\").toLowerCase();
}

async function removeProductIntakeState(workspace: string) {
  await fs.rm(path.join(workspace, ".agent", "product-intake.json"), {
    force: true,
  });
}

async function removeDirectoryWithRetry(directory: string) {
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 30; attempt += 1) {
    try {
      await fs.rm(directory, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 500,
      });
      return;
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }

  throw lastError;
}

async function directoryExists(directory: string) {
  try {
    const stat = await fs.stat(directory);
    return stat.isDirectory();
  } catch {
    return false;
  }
}

export const projectServiceTestHooks = {
  createPublicGitHubRepository,
  deleteGitHubRepositoryByUrl,
  formatGitHubError,
  GITHUB_API_TIMEOUT_MS,
  isAgentOsCreatedWorkspace,
  PROJECT_GIT_TIMEOUT_MS,
  parseGitHubRepositoryFullName,
  isGitHubRepositoryNameConflict,
  removeProductIntakeState,
};
