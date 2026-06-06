import { runProjectTools } from "@/lib/tools/tool-service";

type ToolRunRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function POST(request: Request, context: ToolRunRouteContext) {
  const { projectId } = await context.params;
  const body = await request.json().catch(() => ({}));
  const results = await runProjectTools(projectId, {
    toolId: typeof body.toolId === "string" ? body.toolId : null,
  });

  return Response.json({ results }, { status: 201 });
}
