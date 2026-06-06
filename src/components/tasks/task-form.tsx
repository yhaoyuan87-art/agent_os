import type { Task } from "@prisma/client";

type TaskFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  task?: Task;
  submitLabel: string;
};

export function TaskForm({ action, task, submitLabel }: TaskFormProps) {
  return (
    <form action={action} className="space-y-4">
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Title</span>
        <input
          required
          name="title"
          defaultValue={task?.title}
          className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
          placeholder="Implement project task layer"
        />
      </label>

      <label className="block">
        <span className="text-sm font-medium text-slate-700">Description</span>
        <textarea
          name="description"
          defaultValue={task?.description ?? ""}
          rows={5}
          className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
          placeholder="What should be done, what counts as done, and any constraints."
        />
      </label>

      <label className="block">
        <span className="text-sm font-medium text-slate-700">Priority</span>
        <select
          name="priority"
          defaultValue={task?.priority ?? "MEDIUM"}
          className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
        >
          <option value="LOW">Low</option>
          <option value="MEDIUM">Medium</option>
          <option value="HIGH">High</option>
          <option value="URGENT">Urgent</option>
        </select>
      </label>

      <button
        type="submit"
        className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
      >
        {submitLabel}
      </button>
    </form>
  );
}
