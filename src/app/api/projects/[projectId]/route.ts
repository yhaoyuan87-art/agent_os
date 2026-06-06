import { Prisma } from "@prisma/client";
import {
  deleteProject,
  getProject,
  updateProject,
} from "@/lib/projects/project-service";

type ProjectRouteContext = {
  params: Promise<{ projectId: string }>;
};

export async function GET(_request: Request, context: ProjectRouteContext) {
  const { projectId } = await context.params;
  const project = await getProject(projectId);

  if (!project) {
    return Response.json({ error: "Project not found." }, { status: 404 });
  }

  return Response.json({ project });
}

export async function PATCH(request: Request, context: ProjectRouteContext) {
  try {
    const { projectId } = await context.params;
    const body = await request.json();
    const project = await updateProject(projectId, body);

    return Response.json({ project });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: isRecordNotFoundError(error) ? 404 : 400 },
    );
  }
}

export async function DELETE(_request: Request, context: ProjectRouteContext) {
  try {
    const { projectId } = await context.params;
    await deleteProject(projectId);

    return new Response(null, { status: 204 });
  } catch (error) {
    return Response.json(
      {
        error: isRecordNotFoundError(error)
          ? "Project not found."
          : "Unable to delete project.",
      },
      { status: isRecordNotFoundError(error) ? 404 : 400 },
    );
  }
}

function isRecordNotFoundError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  );
}
