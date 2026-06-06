import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { listProjects } from "@/lib/projects/project-service";

export default async function ProjectsPage() {
  const projects = await listProjects();

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <div className="mb-8 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-slate-950">Projects</h1>
            <p className="mt-1 text-sm text-slate-600">
              Manage Agent OS projects and their execution workspace.
            </p>
          </div>
          <Link
            href="/projects/new"
            className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            New Project
          </Link>
        </div>

        {projects.length ? (
          <div className="overflow-hidden rounded-md border border-slate-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Name</th>
                  <th className="px-4 py-3 font-medium">Repo</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {projects.map((project) => (
                  <tr key={project.id} className="hover:bg-slate-50">
                    <td className="px-4 py-4">
                      <Link
                        href={`/projects/${project.id}`}
                        className="font-medium text-slate-950 hover:underline"
                      >
                        {project.name}
                      </Link>
                      {project.description ? (
                        <p className="mt-1 max-w-md truncate text-slate-500">
                          {project.description}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-4 text-slate-600">
                      {project.repoPath || project.githubRepoUrl || "Not linked"}
                    </td>
                    <td className="px-4 py-4">
                      <span className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700">
                        {project.status}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-slate-500">
                      {formatDate(project.updatedAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-md border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
            <h2 className="text-lg font-medium text-slate-950">
              No projects yet
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
              Create the first project to start building the Brain, Task, Eval,
              and Agent execution flow.
            </p>
            <Link
              href="/projects/new"
              className="mt-6 inline-flex rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Create Project
            </Link>
          </div>
        )}
      </main>
    </>
  );
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
