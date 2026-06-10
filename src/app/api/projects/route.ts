import { createProject } from "@/lib/projects/project-service";
import { listProjectSummaries } from "@/lib/projects/project-query-service";

export async function GET() {
  const projects = await listProjectSummaries();

  return Response.json({
    projects: projects.map((project) => ({
      id: project.id,
      name: project.name,
      slug: project.slug,
      description: project.description,
      repoPath: project.repoPath,
      githubRepoUrl: project.githubRepoUrl,
      status: project.status,
      updatedAt: project.updatedAt.toISOString(),
      activeRun: serializeRun(project.activeRun),
      latestRun: serializeRun(project.latestRun),
      totalTokens: project.totalTokens,
      _count: project._count,
    })),
  });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const project = await createProject({
      name: text(body.name),
      description: text(body.description),
      repoPath: text(body.repoPath),
      githubRepoUrl: text(body.githubRepoUrl),
      parentFolder: text(body.parentFolder),
      createLocalWorkspace: body.createLocalWorkspace === true,
      createGithubRepository: body.createGithubRepository === true,
      status: text(body.status),
    });

    return Response.json({ project }, { status: 201 });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
}

function text(value: unknown) {
  return typeof value === "string" ? value : "";
}

type ProjectSummaryRun =
  | Awaited<ReturnType<typeof listProjectSummaries>>[number]["activeRun"]
  | Awaited<ReturnType<typeof listProjectSummaries>>[number]["latestRun"];

function serializeRun(run: ProjectSummaryRun) {
  if (!run) {
    return null;
  }

  return {
    status: run.status,
    mode: run.mode,
    startedAt: run.startedAt?.toISOString() ?? null,
    completedAt: run.completedAt?.toISOString() ?? null,
    totalTokens: run.totalTokens,
    estimatedTokens: run.estimatedTokens,
    task: run.task ? { title: run.task.title } : null,
  };
}
