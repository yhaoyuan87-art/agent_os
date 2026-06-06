import { getEvalGate } from "@/lib/eval/eval-service";

type EvalGateRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function GET(request: Request, context: EvalGateRouteContext) {
  try {
    const { projectId } = await context.params;
    const { searchParams } = new URL(request.url);
    const allowPartial = searchParams.get("allowPartial") === "true";
    const types = searchParams.getAll("type");
    const gate = await getEvalGate(projectId, {
      allowPartial,
      types: types.length ? types : null,
    });

    return Response.json({ gate });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
