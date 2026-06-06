import { runProjectEval } from "@/lib/eval/eval-service";

type RunEvalRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function POST(request: Request, context: RunEvalRouteContext) {
  try {
    const { projectId } = await context.params;
    const body = await request.json();
    const results = await runProjectEval(projectId, {
      taskId: typeof body.taskId === "string" ? body.taskId : null,
      types: Array.isArray(body.types) ? body.types : null,
    });

    return Response.json({ results }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
