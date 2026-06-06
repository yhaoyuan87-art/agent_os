import { describe, expect, it } from "vitest";
import {
  isExcludedPublishPath,
  normalizeGitHubBranchName,
  parseGitHubRepoUrl,
} from "@/lib/tools/tool-service";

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
