"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function createProjectAction(formData: FormData) {
  const { createProject } = await import("@/lib/projects/project-service");
  const project = await createProject({
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    repoPath: String(formData.get("repoPath") ?? ""),
    githubRepoUrl: String(formData.get("githubRepoUrl") ?? ""),
    parentFolder: String(formData.get("parentFolder") ?? ""),
    createLocalWorkspace: formData.get("createLocalWorkspace") === "on",
    createGithubRepository: formData.get("createGithubRepository") === "on",
  });

  revalidatePath("/projects");
  redirect(`/projects/${project.id}/startup`);
}

export async function updateProjectAction(projectId: string, formData: FormData) {
  const { updateProject } = await import("@/lib/projects/project-service");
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
  const { deleteProject } = await import("@/lib/projects/project-service");
  await deleteProject(projectId);

  revalidatePath("/projects");
  redirect("/projects");
}

export async function createStressSuiteAction(formData: FormData) {
  const { ensureStressSuiteProjects } = await import(
    "@/lib/stress/stress-suite-service"
  );

  await ensureStressSuiteProjects({
    parentFolder: String(formData.get("parentFolder") ?? "F:\\"),
    createGithubRepositories: formData.get("createGithubRepositories") === "on",
  });

  revalidatePath("/projects");
  redirect("/projects");
}
