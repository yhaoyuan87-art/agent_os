import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { deleteProjectAction } from "@/app/projects/actions";
import { getProject } from "@/lib/projects/project-service";

type ProjectPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { projectId } = await params;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const deleteAction = deleteProjectAction.bind(null, project.id);

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <Link
              href="/projects"
              className="text-sm text-slate-600 hover:text-slate-950"
            >
              Back to projects
            </Link>
            <h1 className="mt-4 text-3xl font-semibold text-slate-950">
              {project.name}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              {project.description || "No description yet."}
            </p>
          </div>
          <div className="flex gap-3">
            <Link
              href={`/projects/${project.id}/brain`}
              className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Brain
            </Link>
            <Link
              href={`/projects/${project.id}/tasks`}
              className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Tasks
            </Link>
            <Link
              href={`/projects/${project.id}/eval`}
              className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Eval
            </Link>
            <Link
              href={`/projects/${project.id}/agent`}
              className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Agent
            </Link>
            <Link
              href={`/projects/${project.id}/tools`}
              className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Tools
            </Link>
            <Link
              href={`/projects/${project.id}/edit`}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-white"
            >
              Edit
            </Link>
            <form action={deleteAction}>
              <button
                type="submit"
                className="rounded-md border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50"
              >
                Delete
              </button>
            </form>
          </div>
        </div>

        <section className="grid gap-4 md:grid-cols-3">
          <InfoPanel label="Status" value={project.status} />
          <InfoPanel label="Slug" value={project.slug} />
          <InfoPanel label="Updated" value={formatDate(project.updatedAt)} />
        </section>

        <section className="mt-6 rounded-md border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-950">
            Project Links
          </h2>
          <dl className="mt-4 grid gap-4 text-sm md:grid-cols-2">
            <div>
              <dt className="font-medium text-slate-700">Repo Path</dt>
              <dd className="mt-1 break-all text-slate-600">
                {project.repoPath || "Not linked"}
              </dd>
            </div>
            <div>
              <dt className="font-medium text-slate-700">GitHub URL</dt>
              <dd className="mt-1 break-all text-slate-600">
                {project.githubRepoUrl || "Not linked"}
              </dd>
            </div>
          </dl>
        </section>

        <section className="mt-6 rounded-md border border-slate-200 bg-white p-6">
          <h2 className="text-lg font-semibold text-slate-950">
            Available Modules
          </h2>
          <div className="mt-4 grid gap-3 text-sm text-slate-600 md:grid-cols-6">
            <span className="rounded-md border border-slate-200 px-3 py-2">
              Project CRUD
            </span>
            <span className="rounded-md border border-slate-200 px-3 py-2">
              Brain Docs
            </span>
            <span className="rounded-md border border-slate-200 px-3 py-2">
              Task Layer
            </span>
            <span className="rounded-md border border-slate-200 px-3 py-2">
              Eval Results
            </span>
            <span className="rounded-md border border-slate-200 px-3 py-2">
              Agent Runs
            </span>
            <span className="rounded-md border border-slate-200 px-3 py-2">
              Tool Adapters
            </span>
          </div>
        </section>
      </main>
    </>
  );
}

function InfoPanel({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className="mt-2 text-lg font-semibold text-slate-950">{value}</p>
    </div>
  );
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
