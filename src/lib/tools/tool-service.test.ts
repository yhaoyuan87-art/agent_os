import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getGitHubPublishPreview,
  isExcludedPublishPath,
  normalizeGitHubBranchName,
  parseGitHubRepoUrl,
  publishProjectToGitHub,
  splitPublishableChangesFromStatus,
} from "@/lib/tools/tool-service";
import { prisma } from "@/lib/db/prisma";

const createdProjectIds: string[] = [];
const createdWorkspaces: string[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
  delete process.env.GITHUB_TOKEN;
  delete process.env.GH_TOKEN;

  for (const projectId of createdProjectIds.splice(0)) {
    await prisma.project.delete({ where: { id: projectId } }).catch(() => {});
  }

  for (const workspace of createdWorkspaces.splice(0)) {
    await rm(workspace, { recursive: true, force: true }).catch(() => {});
  }
});

describe("parseGitHubRepoUrl", () => {
  it("parses common GitHub URL formats", () => {
    expect(parseGitHubRepoUrl("https://github.com/openai/codex")).toEqual({
      owner: "openai",
      repo: "codex",
    });
    expect(parseGitHubRepoUrl("https://github.com/openai/codex.git")).toEqual({
      owner: "openai",
      repo: "codex",
    });
    expect(parseGitHubRepoUrl("git@github.com:openai/codex.git")).toEqual({
      owner: "openai",
      repo: "codex",
    });
    expect(parseGitHubRepoUrl("git@github.com:/openai/codex.git")).toEqual({
      owner: "openai",
      repo: "codex",
    });
    expect(parseGitHubRepoUrl("openai/codex")).toEqual({
      owner: "openai",
      repo: "codex",
    });
  });

  it("rejects non-GitHub URLs", () => {
    expect(parseGitHubRepoUrl("https://gitlab.com/openai/codex")).toBeNull();
    expect(parseGitHubRepoUrl("not a repo")).toBeNull();
  });
});

describe("normalizeGitHubBranchName", () => {
  it("accepts safe local branch names", () => {
    expect(normalizeGitHubBranchName(" agent-os/github-publish ")).toBe(
      "agent-os/github-publish",
    );
    expect(normalizeGitHubBranchName("feature.github_publish-1")).toBe(
      "feature.github_publish-1",
    );
  });

  it("rejects unsafe branch names", () => {
    expect(() => normalizeGitHubBranchName("")).toThrow(
      "GitHub branch name is required.",
    );
    expect(() => normalizeGitHubBranchName("../main")).toThrow(
      "GitHub branch name is invalid.",
    );
    expect(() => normalizeGitHubBranchName("feature lock")).toThrow(
      "GitHub branch name is invalid.",
    );
    expect(() => normalizeGitHubBranchName("feature.lock")).toThrow(
      "GitHub branch name is invalid.",
    );
    expect(() => normalizeGitHubBranchName("feature@{1}")).toThrow(
      "GitHub branch name is invalid.",
    );
  });
});

describe("isExcludedPublishPath", () => {
  it("excludes local runtime and private files from GitHub publish", () => {
    expect(isExcludedPublishPath(".agent/recovered-codex-logs/index.json")).toBe(
      true,
    );
    expect(isExcludedPublishPath(".idea/misc.xml")).toBe(true);
    expect(isExcludedPublishPath(".env")).toBe(true);
    expect(isExcludedPublishPath("node_modules/pkg/index.js")).toBe(true);
  });

  it("allows project source, docs, and configuration files", () => {
    expect(isExcludedPublishPath("src/lib/tools/tool-service.ts")).toBe(false);
    expect(isExcludedPublishPath("brain/prd.md")).toBe(false);
    expect(isExcludedPublishPath("README.md")).toBe(false);
    expect(isExcludedPublishPath("prisma/schema.prisma")).toBe(false);
  });
});

describe("splitPublishableChangesFromStatus", () => {
  it("keeps only publishable paths from mixed git status output", () => {
    const result = splitPublishableChangesFromStatus(
      [
        " M src/app/page.tsx",
        "?? brain/prd.md",
        "?? .agent/dev-server.log",
        " M .idea/misc.xml",
        "?? .env",
        "?? node_modules/pkg/index.js",
        "R  old.md -> README.md",
      ].join("\n"),
    );

    expect(result.included.map((item) => item.path)).toEqual([
      "src/app/page.tsx",
      "brain/prd.md",
      "README.md",
    ]);
    expect(result.excluded.map((item) => item.path)).toEqual([
      ".agent/dev-server.log",
      ".idea/misc.xml",
      ".env",
      "node_modules/pkg/index.js",
    ]);
  });
});

describe("publishProjectToGitHub", () => {
  it("reports a missing token in preview and blocks publish without staging changes", async () => {
    const workspace = await mkdtemp(path.join(os.tmpdir(), "agentos-preview-no-token-"));
    const remote = await mkdtemp(path.join(os.tmpdir(), "agentos-remote-"));
    createdWorkspaces.push(workspace);
    createdWorkspaces.push(remote);
    initializeGit(workspace, remote);
    await writeFile(path.join(workspace, "README.md"), "# Needs token\n", "utf8");

    const project = await prisma.project.create({
      data: {
        name: "Preview Missing Token",
        slug: `preview-missing-token-${Date.now()}`,
        repoPath: workspace,
        githubRepoUrl: "https://github.com/example/publish-smoke.git",
      },
    });
    createdProjectIds.push(project.id);

    const preview = await getGitHubPublishPreview(project.id);

    expect(preview.ready).toBe(false);
    expect(preview.tokenConfigured).toBe(false);
    expect(preview.changeCount).toBe(1);
    expect(preview.blockers).toContain("没有配置 GITHUB_TOKEN 或 GH_TOKEN。");

    const run = await publishProjectToGitHub(project.id, {
      branchName: "agent-os/missing-token",
      confirm: true,
    });

    expect(run.status).toBe("FAILED");
    expect(run.output).toContain(
      "GitHub publish failed: set GITHUB_TOKEN or GH_TOKEN",
    );

    const status = execFileSync("git", ["status", "--short"], {
      cwd: workspace,
      encoding: "utf8",
    });

    expect(status).toContain("README.md");
  }, 30000);

  it("blocks GitHub publish preview when there are no local publishable changes", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    const workspace = await mkdtemp(path.join(os.tmpdir(), "agentos-preview-"));
    const remote = await mkdtemp(path.join(os.tmpdir(), "agentos-remote-"));
    createdWorkspaces.push(workspace);
    createdWorkspaces.push(remote);
    initializeGit(workspace, remote);

    const project = await prisma.project.create({
      data: {
        name: "Preview Clean",
        slug: `preview-clean-${Date.now()}`,
        repoPath: workspace,
        githubRepoUrl: "https://github.com/example/publish-smoke.git",
      },
    });
    createdProjectIds.push(project.id);

    const preview = await getGitHubPublishPreview(project.id);

    expect(preview.ready).toBe(false);
    expect(preview.changeCount).toBe(0);
    expect(preview.excludedChangeCount).toBe(0);
    expect(preview.blockers).toContain("没有找到可提交的本地可发布改动。");
  }, 30000);

  it("shows excluded local/private changes without treating them as publishable", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    const workspace = await mkdtemp(path.join(os.tmpdir(), "agentos-preview-"));
    const remote = await mkdtemp(path.join(os.tmpdir(), "agentos-remote-"));
    createdWorkspaces.push(workspace);
    createdWorkspaces.push(remote);
    initializeGit(workspace, remote);
    await writeFile(path.join(workspace, ".env"), "SECRET=1\n", "utf8");
    await mkdir(path.join(workspace, ".agent"), { recursive: true });
    await writeFile(path.join(workspace, ".agent", "dev-server.log"), "local\n", "utf8");

    const project = await prisma.project.create({
      data: {
        name: "Preview Excluded Only",
        slug: `preview-excluded-${Date.now()}`,
        repoPath: workspace,
        githubRepoUrl: "https://github.com/example/publish-smoke.git",
      },
    });
    createdProjectIds.push(project.id);

    const preview = await getGitHubPublishPreview(project.id);

    expect(preview.ready).toBe(false);
    expect(preview.changeCount).toBe(0);
    expect(preview.excludedChangeCount).toBe(2);
    expect(preview.excludedChanges.join("\n")).toContain(".env");
    expect(preview.excludedChanges.join("\n")).toContain(".agent/");
    expect(preview.blockers).toContain("没有找到可提交的本地可发布改动。");
  }, 30000);

  it("stages only reviewed files, excludes local artifacts, and opens a draft PR", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    const workspace = await mkdtemp(path.join(os.tmpdir(), "agentos-publish-"));
    const remote = await mkdtemp(path.join(os.tmpdir(), "agentos-remote-"));
    createdWorkspaces.push(workspace);
    createdWorkspaces.push(remote);
    initializeGit(workspace, remote);
    await writeFile(path.join(workspace, "README.md"), "# Updated\n", "utf8");
    await writeFile(path.join(workspace, ".env"), "SECRET=1\n", "utf8");
    await mkdir(path.join(workspace, ".agent"), { recursive: true });
    await writeFile(path.join(workspace, ".agent", "dev-server.log"), "local\n", "utf8");

    const project = await prisma.project.create({
      data: {
        name: "Publish Smoke",
        slug: `publish-smoke-${Date.now()}`,
        repoPath: workspace,
        githubRepoUrl: "https://github.com/example/publish-smoke.git",
      },
    });
    createdProjectIds.push(project.id);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          full_name: "example/publish-smoke",
          private: false,
          default_branch: "main",
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          html_url: "https://github.com/example/publish-smoke/pull/1",
          number: 1,
          state: "open",
        }, { status: 201, statusText: "Created" }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const run = await publishProjectToGitHub(project.id, {
      branchName: "agent-os/publish-smoke",
      baseBranch: "main",
      commitMessage: "Publish smoke",
      prTitle: "Publish smoke",
      prBody: "Smoke PR body",
      draft: true,
      confirm: true,
    });

    expect(run.status).toBe("PASSED");
    expect(run.command).toContain("git add -- <reviewed-files>");
    expect(run.command).not.toContain("git add --all");
    expect(run.output).toContain("Publish Exclusions");
    expect(run.output).toContain(".env");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const prBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(prBody).toMatchObject({
      title: "Publish smoke",
      head: "agent-os/publish-smoke",
      base: "main",
      body: "Smoke PR body",
      draft: true,
    });

    const uncommitted = execFileSync("git", ["status", "--short"], {
      cwd: workspace,
      encoding: "utf8",
    });
    expect(uncommitted).toContain("?? .agent/");
    expect(uncommitted).toContain("?? .env");
    expect(uncommitted).not.toContain("README.md");
  }, 30000);

  it("reuses an existing open pull request for the same head and base", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    const workspace = await mkdtemp(path.join(os.tmpdir(), "agentos-publish-"));
    const remote = await mkdtemp(path.join(os.tmpdir(), "agentos-remote-"));
    createdWorkspaces.push(workspace);
    createdWorkspaces.push(remote);
    initializeGit(workspace, remote);
    await writeFile(path.join(workspace, "README.md"), "# Existing PR\n", "utf8");

    const project = await prisma.project.create({
      data: {
        name: "Publish Existing PR",
        slug: `publish-existing-pr-${Date.now()}`,
        repoPath: workspace,
        githubRepoUrl: "https://github.com/example/publish-smoke.git",
      },
    });
    createdProjectIds.push(project.id);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { message: "Validation Failed" },
          { status: 422, statusText: "Unprocessable Entity" },
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse([
          {
            html_url: "https://github.com/example/publish-smoke/pull/7",
            number: 7,
            state: "open",
          },
        ]),
      );
    vi.stubGlobal("fetch", fetchMock);

    const run = await publishProjectToGitHub(project.id, {
      branchName: "agent-os/publish-smoke",
      baseBranch: "main",
      commitMessage: "Publish existing PR",
      prTitle: "Publish existing PR",
      prBody: "Existing PR body",
      draft: true,
      confirm: true,
    });

    expect(run.status).toBe("PASSED");
    expect(run.output).toContain("reused the open PR");
    expect(run.output).toContain("https://github.com/example/publish-smoke/pull/7");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain(
      "head=example%3Aagent-os%2Fpublish-smoke",
    );
    expect(String(fetchMock.mock.calls[1][0])).toContain("base=main");
  }, 30000);
});

function jsonResponse(
  body: unknown,
  init: { status?: number; statusText?: string } = {},
) {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    statusText: init.statusText ?? "OK",
    headers: { "content-type": "application/json" },
  });
}

function initializeGit(workspace: string, remote: string) {
  execFileSync("git", ["init", "--bare"], { cwd: remote, stdio: "ignore" });
  execFileSync("git", ["init", "-b", "main"], { cwd: workspace, stdio: "ignore" });
  execFileSync("git", ["remote", "add", "origin", "https://github.com/example/publish-smoke.git"], {
    cwd: workspace,
    stdio: "ignore",
  });
  execFileSync(
    "git",
    [
      "config",
      `url.file:///${remote.replaceAll("\\", "/")}.insteadOf`,
      "https://github.com/example/publish-smoke.git",
    ],
    { cwd: workspace, stdio: "ignore" },
  );
  execFileSync("git", ["config", "receive.denyCurrentBranch", "updateInstead"], {
    cwd: workspace,
    stdio: "ignore",
  });
  execFileSync("git", ["-c", "user.name=Agent OS", "-c", "user.email=agent-os@local", "commit", "--allow-empty", "-m", "Initial"], {
    cwd: workspace,
    stdio: "ignore",
  });
}
