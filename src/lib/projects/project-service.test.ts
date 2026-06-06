import { describe, expect, it } from "vitest";
import { normalizeProjectInput } from "@/lib/projects/project-service";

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
