import { listEvalResults } from "@/lib/eval/eval-service";

type EvalsRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, context: EvalsRouteContext) {
  try {
    const { projectId } = await context.params;
    const results = await listEvalResults(projectId);

    return Response.json({ results });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
