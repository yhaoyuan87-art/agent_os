import { promises as fs } from "node:fs";
import path from "node:path";
import type { Project, Task } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";

export const TASK_STATUSES = {
  TODO: "TODO",
  IN_PROGRESS: "IN_PROGRESS",
  BLOCKED: "BLOCKED",
  DONE: "DONE",
  CANCELLED: "CANCELLED",
} as const;

export const TASK_PRIORITIES = {
  LOW: "LOW",
  MEDIUM: "MEDIUM",
  HIGH: "HIGH",
  URGENT: "URGENT",
} as const;

export type TaskStatus = (typeof TASK_STATUSES)[keyof typeof TASK_STATUSES];
export type TaskPriority =
  (typeof TASK_PRIORITIES)[keyof typeof TASK_PRIORITIES];

export type TaskFormInput = {
  title: string;
  description?: string | null;
  status?: string | null;
  priority?: string | null;
  source?: string | null;
};

const VALID_STATUSES = new Set(Object.values(TASK_STATUSES));
const VALID_PRIORITIES = new Set(Object.values(TASK_PRIORITIES));
const ACTIVE_STATUSES = new Set<string>([
  TASK_STATUSES.TODO,
  TASK_STATUSES.IN_PROGRESS,
  TASK_STATUSES.BLOCKED,
]);

export async function listTasks(projectId: string) {
  return prisma.task.findMany({
    where: { projectId },
    include: { history: { orderBy: { createdAt: "desc" } } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
}

export async function getTask(projectId: string, taskId: string) {
  return prisma.task.findFirst({
    where: {
      id: taskId,
      projectId,
    },
    include: { history: { orderBy: { createdAt: "desc" } } },
  });
}

export async function createTask(projectId: string, input: TaskFormInput) {
  await getProjectOrThrow(projectId);
  const data = normalizeTaskInput(input);

  const task = await prisma.task.create({
    data: {
      projectId,
      title: data.title,
      description: data.description,
      priority: data.priority,
      source: data.source,
      status: TASK_STATUSES.TODO,
      history: {
        create: {
          fromStatus: null,
          toStatus: TASK_STATUSES.TODO,
          note: "Task created.",
        },
      },
    },
  });

  await syncTaskDocuments(projectId);

  return task;
}

export async function updateTask(
  projectId: string,
  taskId: string,
  input: TaskFormInput,
) {
  await getTaskOrThrow(projectId, taskId);
  const data = normalizeTaskInput(input);

  const task = await prisma.task.update({
    where: { id: taskId },
    data: {
      title: data.title,
      description: data.description,
      priority: data.priority,
      source: data.source,
    },
  });

  await syncTaskDocuments(projectId);

  return task;
}

export async function updateTaskStatus(
  projectId: string,
  taskId: string,
  nextStatus: string,
  note?: string | null,
) {
  const currentTask = await getTaskOrThrow(projectId, taskId);
  const status = normalizeStatus(nextStatus);

  if (currentTask.status === status) {
    return currentTask;
  }

  const task = await prisma.task.update({
    where: { id: taskId },
    data: {
      status,
      completedAt: status === TASK_STATUSES.DONE ? new Date() : null,
      history: {
        create: {
          fromStatus: currentTask.status,
          toStatus: status,
          note: optionalText(note) ?? `Status changed to ${status}.`,
        },
      },
    },
  });

  await syncTaskDocuments(projectId);

  return task;
}

export async function deleteTask(projectId: string, taskId: string) {
  await getTaskOrThrow(projectId, taskId);
  const task = await prisma.task.delete({ where: { id: taskId } });

  await syncTaskDocuments(projectId);

  return task;
}

export async function getTaskWorkspace(projectId: string) {
  return getAgentRoot(await getProjectOrThrow(projectId));
}

export async function syncTaskDocuments(projectId: string) {
  const project = await getProjectOrThrow(projectId);
  const agentRoot = await getAgentRoot(project);
  const tasks = await prisma.task.findMany({
    where: { projectId },
    orderBy: [{ createdAt: "asc" }],
  });

  await fs.mkdir(agentRoot, { recursive: true });
  await Promise.all([
    fs.writeFile(
      path.join(agentRoot, "current-task.md"),
      renderCurrentTask(tasks),
      "utf8",
    ),
    fs.writeFile(path.join(agentRoot, "sprint.md"), renderSprint(tasks), "utf8"),
    fs.writeFile(
      path.join(agentRoot, "done-checklist.md"),
      renderDoneChecklist(tasks),
      "utf8",
    ),
    fs.writeFile(
      path.join(agentRoot, "eval-checklist.md"),
      renderEvalChecklist(),
      "utf8",
    ),
  ]);
}

function normalizeTaskInput(input: TaskFormInput) {
  const title = input.title.trim();

  if (!title) {
    throw new Error("Task title is required.");
  }

  const priority = normalizePriority(input.priority ?? TASK_PRIORITIES.MEDIUM);

  return {
    title,
    description: optionalText(input.description),
    priority,
    source: optionalText(input.source)?.toUpperCase() ?? "MANUAL",
  };
}

function normalizeStatus(status: string) {
  const normalized = status.trim().toUpperCase();

  if (!VALID_STATUSES.has(normalized as TaskStatus)) {
    throw new Error("Task status is invalid.");
  }

  return normalized;
}

function normalizePriority(priority: string) {
  const normalized = priority.trim().toUpperCase();

  if (!VALID_PRIORITIES.has(normalized as TaskPriority)) {
    throw new Error("Task priority is invalid.");
  }

  return normalized;
}

async function getProjectOrThrow(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });

  if (!project) {
    throw new Error("Project not found.");
  }

  return project;
}

async function getTaskOrThrow(projectId: string, taskId: string) {
  const task = await prisma.task.findFirst({
    where: {
      id: taskId,
      projectId,
    },
  });

  if (!task) {
    throw new Error("Task not found.");
  }

  return task;
}

async function getAgentRoot(project: Project) {
  if (project.agentRoot) {
    return path.resolve(project.agentRoot);
  }

  const agentRoot = path.join(await getProjectWorkspaceRoot(project), ".agent");
  await prisma.project.update({
    where: { id: project.id },
    data: { agentRoot },
  });

  return agentRoot;
}

async function getProjectWorkspaceRoot(project: Project) {
  if (project.repoPath) {
    const repoPath = path.resolve(project.repoPath);

    try {
      const stat = await fs.stat(repoPath);
      if (stat.isDirectory()) {
        return repoPath;
      }
    } catch {
      // Fall back to the local workspace when the configured repo is unavailable.
    }
  }

  return path.join(
    /* turbopackIgnore: true */ process.cwd(),
    ".agent-os",
    "projects",
    project.id,
  );
}

function renderCurrentTask(tasks: Task[]) {
  const task =
    tasks.find((item) => item.status === TASK_STATUSES.IN_PROGRESS) ??
    tasks.find((item) => item.status === TASK_STATUSES.TODO) ??
    tasks.find((item) => item.status === TASK_STATUSES.BLOCKED);

  if (!task) {
    return "# Current Task\n\nNo active task.\n";
  }

  return [
    "# Current Task",
    "",
    `## ${task.title}`,
    "",
    `- Status: ${task.status}`,
    `- Priority: ${task.priority}`,
    `- Source: ${task.source}`,
    "",
    "## Description",
    "",
    task.description || "No description.",
    "",
  ].join("\n");
}

function renderSprint(tasks: Task[]) {
  const activeTasks = tasks.filter((task) => isActiveTaskStatus(task.status));

  return [
    "# Sprint",
    "",
    ...activeTasks.flatMap((task) => [
      `- [ ] ${task.title}`,
      `  - Status: ${task.status}`,
      `  - Priority: ${task.priority}`,
      task.description ? `  - Notes: ${task.description}` : "",
    ]),
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");
}

function renderDoneChecklist(tasks: Task[]) {
  const doneTasks = tasks.filter((task) => task.status === TASK_STATUSES.DONE);

  return [
    "# Done Checklist",
    "",
    ...doneTasks.map((task) => `- [x] ${task.title}`),
    doneTasks.length ? "" : "No completed tasks yet.",
    "",
  ].join("\n");
}

function renderEvalChecklist() {
  return [
    "# Eval Checklist",
    "",
    "- [ ] lint",
    "- [ ] typecheck",
    "- [ ] unit test",
    "- [ ] build",
    "",
  ].join("\n");
}

function optionalText(value?: string | null) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function isActiveTaskStatus(status: string) {
  return ACTIVE_STATUSES.has(status as TaskStatus);
}
