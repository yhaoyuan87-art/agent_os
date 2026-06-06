import { createProject, listProjects } from "@/lib/projects/project-service";

export async function GET() {
  const projects = await listProjects();
  return Response.json({ projects });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const project = await createProject(body);

    return Response.json({ project }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}
