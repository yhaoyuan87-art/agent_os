import Link from "next/link";
import { notFound } from "next/navigation";
import {
  createTaskAction,
  deleteTaskAction,
  updateTaskAction,
  updateTaskStatusAction,
} from "@/app/projects/[projectId]/tasks/actions";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectModuleNav } from "@/components/projects/project-module-nav";
import { TaskForm } from "@/components/tasks/task-form";
import { getProject } from "@/lib/projects/project-query-service";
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
  const taskStatusCounts = Object.values(TASK_STATUSES).map((status) => ({
    status,
    count: tasks.filter((task) => task.status === status).length,
  }));

  return (
    <>
      <AppHeader />
      <main className="ao-page ao-module-page flex-1">
        <div className="ao-page-header ao-enter">
          <div>
            <Link href={`/projects/${project.id}`} className="ao-back-link">
              返回项目
            </Link>
            <p className="ao-label mt-5">任务队列</p>
            <h1 className="ao-title mt-3 text-4xl">任务控制台</h1>
            <p className="ao-copy mt-3 max-w-3xl text-sm">
              查看、编辑和手动维护任务。启动向导生成任务后，可先在这里 review，再进入 Agent 执行。
            </p>
          </div>
          <div className="ao-panel max-w-md px-4 py-3 text-right text-xs text-[#99aaa1]">
            <p className="font-bold text-white">Agent 工作目录</p>
            <p className="mt-1 break-all">{agentWorkspace}</p>
          </div>
        </div>

        <ProjectModuleNav projectId={project.id} active="tasks" />

        <section className="ao-v2-task-radar ao-enter">
          <div>
            <span>QUEUE RADAR</span>
            <h2>
              <span>任务不是清单，</span>
              <span>是生产线上的工件。</span>
            </h2>
            <p>先看队列分布，再决定要编辑、推进、阻塞还是交给 Agent 执行。</p>
          </div>
          <div className="ao-v2-task-radar-bars">
            {taskStatusCounts.map((item) => (
              <div key={item.status}>
                <strong>{item.count}</strong>
                <span>{formatTaskStatus(item.status)}</span>
              </div>
            ))}
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
          <aside className="space-y-4">
            <div className="ao-panel ao-enter p-3">
              <p className="ao-label px-2 py-1">任务列表</p>
              {tasks.length ? (
                <nav className="mt-2 space-y-1">
                  {tasks.map((task) => (
                    <Link
                      key={task.id}
                      href={`/projects/${project.id}/tasks?task=${task.id}`}
                      className={`block rounded-md border px-3 py-2 text-sm transition ${
                        task.id === selectedTask?.id
                          ? "border-[#44f2aa]/50 bg-[#44f2aa]/12 text-white"
                          : "border-transparent text-[#c6d6ce] hover:border-white/10 hover:bg-white/[0.04]"
                      }`}
                    >
                      <span className="block font-bold">{task.title}</span>
                      <span className="mt-1 block text-xs opacity-75">
                        {formatTaskStatus(task.status)} · {formatTaskPriority(task.priority)}
                      </span>
                    </Link>
                  ))}
                </nav>
              ) : (
                <p className="px-2 py-6 text-sm text-[#99aaa1]">
                  暂无任务。生成 Brain 后，首批任务会出现在这里。
                </p>
              )}
            </div>

            <div className="ao-panel ao-enter p-4">
              <h2 className="text-sm font-bold text-white">新建任务</h2>
              <div className="mt-4">
                <TaskForm action={createAction} submitLabel="创建任务" />
              </div>
            </div>
          </aside>

          <section className="space-y-6">
            {selectedTask ? (
              <>
                <div className="ao-panel-strong p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <p className="ao-label">{formatTaskPriority(selectedTask.priority)}</p>
                      <h2 className="mt-2 text-2xl font-bold text-white">
                        {selectedTask.title}
                      </h2>
                      <p className="ao-copy mt-3 whitespace-pre-wrap text-sm">
                        {selectedTask.description || "暂无描述。"}
                      </p>
                    </div>
                    <span className="rounded-md border border-white/10 bg-black/30 px-2 py-1 text-xs font-bold text-[#d9f6e8]">
                      {formatTaskStatus(selectedTask.status)}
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
                            className="ao-button-secondary min-h-0 px-3 py-2 text-xs disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {formatTaskStatus(status)}
                          </button>
                        </form>
                      );
                    })}
                  </div>
                </div>

                {updateAction ? (
                  <div className="ao-panel p-5">
                    <h2 className="text-lg font-bold text-white">编辑任务</h2>
                    <div className="mt-4">
                      <TaskForm
                        action={updateAction}
                        task={selectedTask}
                        submitLabel="保存任务"
                      />
                    </div>
                  </div>
                ) : null}

                <div className="ao-panel p-5">
                  <div className="flex items-center justify-between gap-4">
                    <h2 className="text-lg font-bold text-white">历史</h2>
                    {deleteAction ? (
                      <form action={deleteAction}>
                        <button type="submit" className="ao-button-danger min-h-0 px-3 py-2 text-xs">
                          删除任务
                        </button>
                      </form>
                    ) : null}
                  </div>
                  <div className="mt-4 space-y-3">
                    {selectedTask.history.map((history) => (
                      <div
                        key={history.id}
                        className="rounded-md border border-white/10 bg-black/25 px-3 py-2 text-sm text-[#c6d6ce]"
                      >
                        <p className="font-bold text-white">
                          {history.fromStatus
                            ? formatTaskStatus(history.fromStatus)
                            : "开始"}{" "}
                          → {formatTaskStatus(history.toStatus)}
                        </p>
                        <p className="mt-1">{history.note || "无备注。"}</p>
                        <p className="mt-1 text-xs text-[#99aaa1]">
                          {formatDate(history.createdAt)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="ao-panel border-dashed px-6 py-12 text-center">
                <h2 className="text-lg font-bold text-white">还没有任务</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-[#99aaa1]">
                  可以手动创建任务，也可以回到启动向导生成 Brain 和首批任务。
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
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatTaskStatus(status: string) {
  const labels: Record<string, string> = {
    TODO: "待办",
    IN_PROGRESS: "进行中",
    BLOCKED: "阻塞",
    DONE: "完成",
    CANCELLED: "已取消",
  };

  return labels[status] ?? status;
}

function formatTaskPriority(priority: string) {
  const labels: Record<string, string> = {
    LOW: "低优先级",
    MEDIUM: "中优先级",
    HIGH: "高优先级",
    URGENT: "紧急",
  };

  return labels[priority] ?? priority;
}
