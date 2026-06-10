import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { deleteProject } from "@/lib/projects/project-service";

type ProjectRouteContext = {
  params: Promise<{ projectId: string }>;
};

const ACTIVE_STATUS = "ACTIVE";
const ARCHIVED_STATUS = "ARCHIVED";
const VALID_STATUSES = new Set([ACTIVE_STATUS, ARCHIVED_STATUS]);

export async function GET(_request: Request, context: ProjectRouteContext) {
  const { projectId } = await context.params;
  const project = await prisma.project.findUnique({ where: { id: projectId } });

  if (!project) {
    return Response.json({ error: "Project not found." }, { status: 404 });
  }

  return Response.json({ project });
}

export async function PATCH(request: Request, context: ProjectRouteContext) {
  try {
    const { projectId } = await context.params;
    const body = await request.json();
    const data = normalizeProjectPatch(body);
    const project = await prisma.project.update({
      where: { id: projectId },
      data,
    });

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

function normalizeProjectPatch(input: Record<string, unknown>) {
  const name = typeof input.name === "string" ? input.name.trim() : "";

  if (!name) {
    throw new Error("Project name is required.");
  }

  const status =
    typeof input.status === "string" && input.status.trim()
      ? input.status.trim().toUpperCase()
      : ACTIVE_STATUS;

  if (!VALID_STATUSES.has(status)) {
    throw new Error("Project status is invalid.");
  }

  return {
    name,
    description: optionalText(input.description),
    repoPath: optionalText(input.repoPath),
    githubRepoUrl: optionalText(input.githubRepoUrl),
    status,
  };
}

function optionalText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function isRecordNotFoundError(error: unknown) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2025"
  );
}
