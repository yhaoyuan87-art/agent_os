import { publishProjectToGitHub } from "@/lib/tools/tool-service";

type GitHubPublishRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function POST(
  request: Request,
  context: GitHubPublishRouteContext,
) {
  try {
    const { projectId } = await context.params;
    const body = await request.json().catch(() => ({}));
    const run = await publishProjectToGitHub(projectId, {
      branchName: typeof body.branchName === "string" ? body.branchName : null,
      commitMessage:
        typeof body.commitMessage === "string" ? body.commitMessage : null,
      prTitle: typeof body.prTitle === "string" ? body.prTitle : null,
      prBody: typeof body.prBody === "string" ? body.prBody : null,
      baseBranch: typeof body.baseBranch === "string" ? body.baseBranch : null,
      draft: body.draft === true,
      confirm: body.confirm === true,
    });

    return Response.json(
      { run },
      { status: run.status === "PASSED" ? 201 : 409 },
    );
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
