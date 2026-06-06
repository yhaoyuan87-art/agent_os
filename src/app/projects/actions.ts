"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  createProject,
  deleteProject,
  updateProject,
} from "@/lib/projects/project-service";

export async function createProjectAction(formData: FormData) {
  const project = await createProject({
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    repoPath: String(formData.get("repoPath") ?? ""),
    githubRepoUrl: String(formData.get("githubRepoUrl") ?? ""),
  });

  revalidatePath("/projects");
  redirect(`/projects/${project.id}`);
}

export async function updateProjectAction(projectId: string, formData: FormData) {
  await updateProject(projectId, {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    repoPath: String(formData.get("repoPath") ?? ""),
    githubRepoUrl: String(formData.get("githubRepoUrl") ?? ""),
    status: String(formData.get("status") ?? "ACTIVE"),
  });

  revalidatePath("/projects");
  revalidatePath(`/projects/${projectId}`);
  redirect(`/projects/${projectId}`);
}

export async function deleteProjectAction(projectId: string) {
  await deleteProject(projectId);

  revalidatePath("/projects");
  redirect("/projects");
}
