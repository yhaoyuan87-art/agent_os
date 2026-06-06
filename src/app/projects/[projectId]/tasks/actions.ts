"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createTask,
  deleteTask,
  updateTask,
  updateTaskStatus,
} from "@/lib/tasks/task-service";

export async function createTaskAction(projectId: string, formData: FormData) {
  const task = await createTask(projectId, {
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    priority: String(formData.get("priority") ?? "MEDIUM"),
  });

  revalidatePath(`/projects/${projectId}/tasks`);
  redirect(`/projects/${projectId}/tasks?task=${task.id}`);
}

export async function updateTaskAction(
  projectId: string,
  taskId: string,
  formData: FormData,
) {
  await updateTask(projectId, taskId, {
    title: String(formData.get("title") ?? ""),
    description: String(formData.get("description") ?? ""),
    priority: String(formData.get("priority") ?? "MEDIUM"),
  });

  revalidatePath(`/projects/${projectId}/tasks`);
  redirect(`/projects/${projectId}/tasks?task=${taskId}`);
}

export async function updateTaskStatusAction(
  projectId: string,
  taskId: string,
  status: string,
) {
  await updateTaskStatus(projectId, taskId, status);

  revalidatePath(`/projects/${projectId}/tasks`);
  redirect(`/projects/${projectId}/tasks?task=${taskId}`);
}

export async function deleteTaskAction(projectId: string, taskId: string) {
  await deleteTask(projectId, taskId);

  revalidatePath(`/projects/${projectId}/tasks`);
  redirect(`/projects/${projectId}/tasks`);
}
