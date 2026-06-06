import {
  getToolHealth,
  listToolAdapters,
  listToolRuns,
} from "@/lib/tools/tool-service";

type ToolsRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, context: ToolsRouteContext) {
  const { projectId } = await context.params;
  const [adapters, health, runs] = await Promise.all([
    listToolAdapters(),
    getToolHealth(projectId),
    listToolRuns(projectId),
  ]);

  return Response.json({ adapters, health, runs });
}
