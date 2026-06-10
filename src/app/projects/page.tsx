import { AppHeader } from "@/components/layout/app-header";
import {
  ProjectsDashboard,
  type ProjectSummaryForClient,
} from "@/components/projects/projects-dashboard";
import { listProjectSummaries } from "@/lib/projects/project-query-service";

export default async function ProjectsPage() {
  const projects = await listProjectSummaries();

  return (
    <>
      <AppHeader />
      <main className="ao-page flex-1">
        <ProjectsDashboard
          initialProjects={serializeProjectSummaries(projects)}
        />
      </main>
    </>
  );
}

function serializeProjectSummaries(
  projects: Awaited<ReturnType<typeof listProjectSummaries>>,
): ProjectSummaryForClient[] {
  return projects.map((project) => ({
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
  }));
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
