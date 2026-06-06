import {
  getBrainDocument,
  updateBrainDocument,
} from "@/lib/brain/brain-service";

type BrainDocumentRouteContext = {
  params: Promise<{ projectId: string; documentId: string }>;
};

export async function GET(
  _request: Request,
  context: BrainDocumentRouteContext,
) {
  try {
    const { projectId, documentId } = await context.params;
    const document = await getBrainDocument(projectId, documentId);

    return Response.json({ document });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 404 },
    );
  }
}

export async function PUT(
  request: Request,
  context: BrainDocumentRouteContext,
) {
  try {
    const { projectId, documentId } = await context.params;
    const body = await request.json();
    const document = await updateBrainDocument(
      projectId,
      documentId,
      String(body.content ?? ""),
    );

    return Response.json({ document });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
