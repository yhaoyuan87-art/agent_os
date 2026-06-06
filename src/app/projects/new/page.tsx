import Link from "next/link";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectForm } from "@/components/projects/project-form";
import { createProjectAction } from "@/app/projects/actions";

export default function NewProjectPage() {
  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-8">
        <Link href="/projects" className="text-sm text-slate-600 hover:text-slate-950">
          Back to projects
        </Link>
        <div className="mt-6 rounded-md border border-slate-200 bg-white p-6">
          <h1 className="text-2xl font-semibold text-slate-950">
            Create Project
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Register a codebase that Agent OS will manage.
          </p>
          <div className="mt-8">
            <ProjectForm action={createProjectAction} submitLabel="Create Project" />
          </div>
        </div>
      </main>
    </>
  );
}
