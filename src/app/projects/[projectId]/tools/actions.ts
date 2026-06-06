"use server";

import { revalidatePath } from "next/cache";
import {
  publishProjectToGitHub,
  runProjectTools,
} from "@/lib/tools/tool-service";

export async function runToolAction(projectId: string, formData: FormData) {
  const toolId = String(formData.get("toolId") ?? "all");

  await runProjectTools(projectId, { toolId });
  revalidatePath(`/projects/${projectId}/tools`);
}

export async function publishGitHubAction(
  projectId: string,
  formData: FormData,
) {
  await publishProjectToGitHub(projectId, {
    branchName: getLastFormValue(formData, "branchName"),
    commitMessage: getLastFormValue(formData, "commitMessage"),
    prTitle: getLastFormValue(formData, "prTitle"),
    prBody: getLastFormValue(formData, "prBody"),
    baseBranch: getLastFormValue(formData, "baseBranch"),
    draft: formData.get("draft") === "on",
    confirm: formData.get("confirm") === "on",
  });

  revalidatePath(`/projects/${projectId}/tools`);
}

function getLastFormValue(formData: FormData, name: string) {
  const values = formData.getAll(name);
  const value = values.at(-1);

  return typeof value === "string" ? value : "";
}
