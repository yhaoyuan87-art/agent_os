import { summarizeAgentRunsForClient } from "@/lib/agent/agent-run-presenter";
import { listAgentRuns, runAgentTask } from "@/lib/agent/agent-service";

type AgentRunsRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, context: AgentRunsRouteContext) {
  try {
    const { projectId } = await context.params;
    const runs = await listAgentRuns(projectId);

    return Response.json({ runs: summarizeAgentRunsForClient(runs) });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}

export async function POST(request: Request, context: AgentRunsRouteContext) {
  try {
    const { projectId } = await context.params;
    const body = await request.json();
    const run = await runAgentTask(projectId, {
      taskId: typeof body.taskId === "string" ? body.taskId : null,
      allowPartial: body.allowPartial === true,
      useCodexCli: body.useCodexCli === true,
      executionMode:
        typeof body.executionMode === "string" ? body.executionMode : null,
      confirmWrite: body.confirmWrite === true,
    });

    return Response.json({ run }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
