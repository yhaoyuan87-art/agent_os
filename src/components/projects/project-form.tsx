import type { Project } from "@prisma/client";

type ProjectFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  project?: Project;
  submitLabel: string;
};

export function ProjectForm({ action, project, submitLabel }: ProjectFormProps) {
  return (
    <form action={action} className="space-y-6">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Name</span>
        <input
          required
          name="name"
          defaultValue={project?.name}
          className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-slate-950 outline-none focus:border-slate-900"
          placeholder="My Agent OS project"
        />
      </label>

      <label className="block">
        <span className="text-sm font-medium text-slate-700">Description</span>
        <textarea
          name="description"
          defaultValue={project?.description ?? ""}
          rows={4}
          className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-slate-950 outline-none focus:border-slate-900"
          placeholder="What this project manages"
        />
      </label>

      <div className="grid gap-6 md:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium text-slate-700">Repo Path</span>
          <input
            name="repoPath"
            defaultValue={project?.repoPath ?? ""}
            className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-slate-950 outline-none focus:border-slate-900"
            placeholder="C:\Projects\app"
          />
        </label>

        <label className="block">
          <span className="text-sm font-medium text-slate-700">GitHub URL</span>
          <input
            name="githubRepoUrl"
            defaultValue={project?.githubRepoUrl ?? ""}
            className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-slate-950 outline-none focus:border-slate-900"
            placeholder="https://github.com/org/repo"
          />
        </label>
      </div>

      {project ? (
        <label className="block max-w-xs">
          <span className="text-sm font-medium text-slate-700">Status</span>
          <select
            name="status"
            defaultValue={project.status}
            className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-slate-950 outline-none focus:border-slate-900"
          >
            <option value="ACTIVE">Active</option>
            <option value="ARCHIVED">Archived</option>
          </select>
        </label>
      ) : null}

      <button
        type="submit"
        className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
      >
        {submitLabel}
      </button>
    </form>
  );
}
