import { describe, expect, it } from "vitest";
import { parseGitHubRepoUrl } from "@/lib/tools/tool-service";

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
