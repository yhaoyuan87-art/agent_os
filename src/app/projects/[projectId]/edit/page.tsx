import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectForm } from "@/components/projects/project-form";
import { updateProjectAction } from "@/app/projects/actions";
import { getProject } from "@/lib/projects/project-service";

type EditProjectPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function EditProjectPage({ params }: EditProjectPageProps) {
  const { projectId } = await params;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const updateAction = updateProjectAction.bind(null, project.id);

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
        <Link
          href={`/projects/${project.id}`}
          className="text-sm text-slate-600 hover:text-slate-950"
        >
          Back to project
        </Link>
        <div className="mt-6 rounded-md border border-slate-200 bg-white p-6">
          <h1 className="text-2xl font-semibold text-slate-950">
            Edit Project
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Update the project metadata used by Agent OS.
          </p>
          <div className="mt-8">
            <ProjectForm
              action={updateAction}
              project={project}
              submitLabel="Save Changes"
            />
          </div>
        </div>
      </main>
    </>
  );
}
