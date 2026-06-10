import { afterEach, describe, expect, it, vi } from "vitest";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { prisma } from "@/lib/db/prisma";
import {
  createProject,
  deleteProject,
  normalizeProjectInput,
  projectServiceTestHooks,
} from "@/lib/projects/project-service";

const execFileAsync = promisify(execFile);

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GITHUB_TOKEN;
  delete process.env.GH_TOKEN;
});

describe("normalizeProjectInput", () => {
  it("trims text fields and defaults status to ACTIVE", () => {
    expect(
      normalizeProjectInput({
        name: "  Agent OS  ",
        description: "  single agent console  ",
        repoPath: "  C:/repo/agent_os  ",
        githubRepoUrl: "  https://github.com/example/agent_os  ",
      }),
    ).toEqual({
      name: "Agent OS",
      description: "single agent console",
      repoPath: "C:/repo/agent_os",
      githubRepoUrl: "https://github.com/example/agent_os",
      status: "ACTIVE",
    });
  });

  it("rejects blank names and invalid statuses", () => {
    expect(() => normalizeProjectInput({ name: "   " })).toThrow(
      "Project name is required.",
    );

    expect(() =>
      normalizeProjectInput({ name: "Agent OS", status: "deleted" }),
    ).toThrow("Project status is invalid.");
  });
});

describe("createPublicGitHubRepository", () => {
  it("retries with a suffixed name when GitHub reports a repository name conflict", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "Repository creation failed.",
            errors: [
              {
                resource: "Repository",
                field: "name",
                code: "custom",
                message: "name already exists on this account",
              },
            ],
          }),
          { status: 422, statusText: "Unprocessable Entity" },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            clone_url: "https://github.com/example/project-2.git",
          }),
          { status: 201, statusText: "Created" },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      projectServiceTestHooks.createPublicGitHubRepository("project"),
    ).resolves.toBe("https://github.com/example/project-2.git");

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      name: "project",
      private: false,
    });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({
      name: "project-2",
      private: false,
    });
  });
});

describe("createProject local and GitHub bootstrap", () => {
  it("keeps project GitHub and git bootstrap operations bounded by timeouts", () => {
    expect(projectServiceTestHooks.GITHUB_API_TIMEOUT_MS).toBe(30 * 1000);
    expect(projectServiceTestHooks.PROJECT_GIT_TIMEOUT_MS).toBe(30 * 1000);
  });

  it("creates a local workspace, public GitHub repo, git main branch, README, and pushes the bootstrap commit", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    const parent = await mkdtemp(path.join(os.tmpdir(), "agentos-create-parent-"));
    const remoteRoot = await mkdtemp(path.join(os.tmpdir(), "agentos-create-remote-"));
    const bareRemote = path.join(remoteRoot, "project.git");
    let projectId = "";

    await execFileAsync("git", ["init", "--bare", bareRemote], {
      windowsHide: true,
    });

    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          clone_url: pathToGitRemoteUrl(bareRemote),
        }),
        { status: 201, statusText: "Created" },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    try {
      const project = await createProject({
        name: "Launch Console",
        description: "A real 0-1 product created from the web flow.",
        parentFolder: parent,
        createLocalWorkspace: true,
        createGithubRepository: true,
      });
      projectId = project.id;

      expect(project.slug).toBe("launch-console");
      expect(project.repoPath).toBe(path.join(parent, "launch-console"));
      expect(project.githubRepoUrl).toBe(pathToGitRemoteUrl(bareRemote));

      expect(fetchMock).toHaveBeenCalledWith(
        "https://api.github.com/user/repos",
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            name: "launch-console",
            private: false,
            auto_init: false,
          }),
        }),
      );

      const workspace = project.repoPath!;
      await expect(stat(path.join(workspace, ".agent", "created-workspace.json"))).resolves.toBeTruthy();
      await expect(stat(path.join(workspace, ".git"))).resolves.toBeTruthy();
      await expect(readFile(path.join(workspace, "README.md"), "utf8")).resolves.toContain(
        "# Launch Console",
      );

      await expect(runGit(["branch", "--show-current"], workspace)).resolves.toBe("main");
      await expect(runGit(["remote", "get-url", "origin"], workspace)).resolves.toBe(
        pathToGitRemoteUrl(bareRemote),
      );
      await expect(runGit(["log", "--oneline", "-1"], workspace)).resolves.toContain(
        "Initialize project",
      );
      await expect(runGit(["rev-parse", "--verify", "refs/heads/main"], bareRemote)).resolves.toMatch(
        /^[a-f0-9]{40}$/,
      );
    } finally {
      if (projectId) {
        await prisma.project.delete({ where: { id: projectId } }).catch(() => {});
      }
      await rm(parent, { recursive: true, force: true });
      await rm(remoteRoot, { recursive: true, force: true });
    }
  }, 30000);
});

describe("deleteGitHubRepositoryByUrl", () => {
  it("parses GitHub repository URLs", () => {
    expect(
      projectServiceTestHooks.parseGitHubRepositoryFullName(
        "https://github.com/example/project.git",
      ),
    ).toBe("example/project");
    expect(
      projectServiceTestHooks.parseGitHubRepositoryFullName(
        "git@github.com:example/project.git",
      ),
    ).toBe("example/project");
    expect(
      projectServiceTestHooks.parseGitHubRepositoryFullName(
        "https://gitlab.com/example/project",
      ),
    ).toBeNull();
  });

  it("deletes the GitHub repository and treats 404 as already deleted", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      projectServiceTestHooks.deleteGitHubRepositoryByUrl(
        "https://github.com/example/project.git",
      ),
    ).resolves.toBeUndefined();
    await expect(
      projectServiceTestHooks.deleteGitHubRepositoryByUrl(
        "git@github.com:example/project.git",
      ),
    ).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.github.com/repos/example/project",
    );
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: "DELETE" });
  });
});

describe("local project artifact cleanup safety", () => {
  it("only treats the default F drive slug folder as an Agent OS created workspace", async () => {
    await expect(
      projectServiceTestHooks.isAgentOsCreatedWorkspace(
        "F:\\ai-frontier-navigation",
        "ai-frontier-navigation",
      ),
    ).resolves.toBe(true);
    await expect(
      projectServiceTestHooks.isAgentOsCreatedWorkspace(
        "C:\\Users\\12725\\Documents\\agent_os",
        "agent-os",
      ),
    ).resolves.toBe(false);
    await expect(
      projectServiceTestHooks.isAgentOsCreatedWorkspace(
        "F:\\some-other-folder",
        "ai-frontier-navigation",
      ),
    ).resolves.toBe(false);
  });

  it("removes stale PM intake state without deleting an existing project workspace", async () => {
    const workspace = await mkdtemp(path.join(os.tmpdir(), "agentos-cleanup-"));

    try {
      await mkdir(path.join(workspace, ".agent"), { recursive: true });
      await writeFile(
        path.join(workspace, ".agent", "product-intake.json"),
        "{}",
        "utf8",
      );
      await writeFile(path.join(workspace, "README.md"), "# Existing project\n", "utf8");

      await projectServiceTestHooks.removeProductIntakeState(workspace);

      await expect(
        stat(path.join(workspace, ".agent", "product-intake.json")),
      ).rejects.toThrow();
      await expect(stat(path.join(workspace, "README.md"))).resolves.toBeTruthy();
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  });

  it("deletes a custom-parent workspace when Agent OS created it", async () => {
    const parent = await mkdtemp(path.join(os.tmpdir(), "agentos-delete-parent-"));
    let repoPath = "";

    try {
      const project = await createProject({
        name: "Delete Custom Workspace",
        description: "Temporary project for cleanup verification.",
        parentFolder: parent,
        createLocalWorkspace: true,
        createGithubRepository: false,
      });
      repoPath = project.repoPath ?? "";

      await expect(stat(repoPath)).resolves.toBeTruthy();

      await deleteProject(project.id);

      await expect(stat(repoPath)).rejects.toThrow();
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  it("deletes the GitHub repository and Agent OS-created workspace together", async () => {
    process.env.GITHUB_TOKEN = "ghp_test_token";
    const parent = await mkdtemp(path.join(os.tmpdir(), "agentos-delete-github-"));
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);

    try {
      const project = await createProject({
        name: "Delete GitHub Workspace",
        description: "Temporary project for GitHub deletion verification.",
        parentFolder: parent,
        githubRepoUrl: "https://github.com/example/delete-github-workspace.git",
        createLocalWorkspace: true,
        createGithubRepository: false,
      });
      const repoPath = project.repoPath ?? "";

      await deleteProject(project.id);

      expect(fetchMock).toHaveBeenCalledWith(
        "https://api.github.com/repos/example/delete-github-workspace",
        expect.objectContaining({ method: "DELETE" }),
      );
      await expect(stat(repoPath)).rejects.toThrow();
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  it("still removes local project artifacts when GitHub deletion is not authorized", async () => {
    const parent = await mkdtemp(path.join(os.tmpdir(), "agentos-delete-no-token-"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    try {
      const project = await createProject({
        name: "Delete Without Token",
        description: "Temporary project for unauthenticated deletion verification.",
        parentFolder: parent,
        githubRepoUrl: "https://github.com/example/delete-without-token.git",
        createLocalWorkspace: true,
        createGithubRepository: false,
      });
      const repoPath = project.repoPath ?? "";

      await deleteProject(project.id);

      expect(fetchMock).not.toHaveBeenCalled();
      await expect(stat(repoPath)).rejects.toThrow();
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });

  it("deletes the project record even when its local workspace was already removed", async () => {
    const parent = await mkdtemp(path.join(os.tmpdir(), "agentos-missing-workspace-"));
    const project = await createProject({
      name: "Missing Workspace Delete",
      description: "Temporary project for missing workspace deletion.",
      parentFolder: parent,
      createLocalWorkspace: true,
      createGithubRepository: false,
    });

    await rm(parent, { recursive: true, force: true });

    await expect(deleteProject(project.id)).resolves.toMatchObject({
      id: project.id,
    });
  });
});

async function runGit(args: string[], cwd: string) {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    windowsHide: true,
  });

  return stdout.trim();
}

function pathToGitRemoteUrl(value: string) {
  return `file:///${value.replace(/\\/g, "/")}`;
}
