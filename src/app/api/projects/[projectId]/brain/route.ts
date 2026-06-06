import {
  createAdrDocument,
  initializeBrain,
} from "@/lib/brain/brain-service";

type BrainRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, context: BrainRouteContext) {
  try {
    const { projectId } = await context.params;
    const documents = await initializeBrain(projectId);

    return Response.json({ documents });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}

export async function POST(request: Request, context: BrainRouteContext) {
  try {
    const { projectId } = await context.params;
    const body = await request.json();
    const document = await createAdrDocument(projectId, String(body.title ?? ""));

    return Response.json({ document }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
