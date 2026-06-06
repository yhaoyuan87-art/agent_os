import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { TaskForm } from "@/components/tasks/task-form";
import {
  createTaskAction,
  deleteTaskAction,
  updateTaskAction,
  updateTaskStatusAction,
} from "@/app/projects/[projectId]/tasks/actions";
import { getProject } from "@/lib/projects/project-service";
import {
  getTaskWorkspace,
  listTasks,
  TASK_STATUSES,
} from "@/lib/tasks/task-service";

type TasksPageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ task?: string }>;
};

export default async function TasksPage({
  params,
  searchParams,
}: TasksPageProps) {
  const { projectId } = await params;
  const { task: selectedTaskId } = await searchParams;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const tasks = await listTasks(project.id);
  const selectedTask =
    tasks.find((task) => task.id === selectedTaskId) ?? tasks[0] ?? null;
  const agentWorkspace = await getTaskWorkspace(project.id);
  const createAction = createTaskAction.bind(null, project.id);
  const updateAction = selectedTask
    ? updateTaskAction.bind(null, project.id, selectedTask.id)
    : null;
  const deleteAction = selectedTask
    ? deleteTaskAction.bind(null, project.id, selectedTask.id)
    : null;

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <Link
              href={`/projects/${project.id}`}
              className="text-sm text-slate-600 hover:text-slate-950"
            >
              Back to project
            </Link>
            <h1 className="mt-4 text-3xl font-semibold text-slate-950">
              Tasks
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-600">
              Create execution-ready tasks and keep the project `.agent`
              documents in sync.
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-right text-xs text-slate-500">
            <p className="font-medium text-slate-700">Agent root</p>
            <p className="mt-1 max-w-sm break-all">{agentWorkspace}</p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
          <aside className="space-y-4">
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <p className="px-2 py-1 text-xs font-semibold uppercase text-slate-500">
                Task List
              </p>
              {tasks.length ? (
                <nav className="mt-2 space-y-1">
                  {tasks.map((task) => (
                    <Link
                      key={task.id}
                      href={`/projects/${project.id}/tasks?task=${task.id}`}
                      className={`block rounded-md px-3 py-2 text-sm ${
                        task.id === selectedTask?.id
                          ? "bg-slate-950 text-white"
                          : "text-slate-700 hover:bg-slate-100"
                      }`}
                    >
                      <span className="block font-medium">{task.title}</span>
                      <span className="mt-1 block text-xs opacity-75">
                        {task.status} - {task.priority}
                      </span>
                    </Link>
                  ))}
                </nav>
              ) : (
                <p className="px-2 py-6 text-sm text-slate-500">
                  No tasks yet.
                </p>
              )}
            </div>

            <div className="rounded-md border border-slate-200 bg-white p-4">
              <h2 className="text-sm font-semibold text-slate-950">
                New Task
              </h2>
              <div className="mt-4">
                <TaskForm action={createAction} submitLabel="Create Task" />
              </div>
            </div>
          </aside>

          <section className="space-y-6">
            {selectedTask ? (
              <>
                <div className="rounded-md border border-slate-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-xl font-semibold text-slate-950">
                        {selectedTask.title}
                      </h2>
                      <p className="mt-2 text-sm text-slate-600">
                        {selectedTask.description || "No description."}
                      </p>
                    </div>
                    <span className="rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700">
                      {selectedTask.status}
                    </span>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2">
                    {Object.values(TASK_STATUSES).map((status) => {
                      const statusAction = updateTaskStatusAction.bind(
                        null,
                        project.id,
                        selectedTask.id,
                        status,
                      );

                      return (
                        <form key={status} action={statusAction}>
                          <button
                            type="submit"
                            disabled={selectedTask.status === status}
                            className="rounded-md border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {status}
                          </button>
                        </form>
                      );
                    })}
                  </div>
                </div>

                {updateAction ? (
                  <div className="rounded-md border border-slate-200 bg-white p-5">
                    <h2 className="text-lg font-semibold text-slate-950">
                      Edit Task
                    </h2>
                    <div className="mt-4">
                      <TaskForm
                        action={updateAction}
                        task={selectedTask}
                        submitLabel="Save Task"
                      />
                    </div>
                  </div>
                ) : null}

                <div className="rounded-md border border-slate-200 bg-white p-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-lg font-semibold text-slate-950">
                      History
                    </h2>
                    {deleteAction ? (
                      <form action={deleteAction}>
                        <button
                          type="submit"
                          className="rounded-md border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                        >
                          Delete Task
                        </button>
                      </form>
                    ) : null}
                  </div>
                  <div className="mt-4 space-y-3">
                    {selectedTask.history.map((history) => (
                      <div
                        key={history.id}
                        className="rounded-md border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-600"
                      >
                        <p className="font-medium text-slate-800">
                          {history.fromStatus || "START"} - {history.toStatus}
                        </p>
                        <p className="mt-1">{history.note || "No note."}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          {formatDate(history.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-md border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
                <h2 className="text-lg font-medium text-slate-950">
                  Create the first task
                </h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                  Phase 3 turns project intent into execution-ready task
                  documents under `.agent`.
                </p>
              </div>
            )}
          </section>
        </div>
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
