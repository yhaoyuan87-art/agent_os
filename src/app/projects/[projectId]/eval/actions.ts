"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runProjectEval } from "@/lib/eval/eval-service";

export async function runEvalAction(projectId: string, formData: FormData) {
  const type = String(formData.get("type") ?? "");
  const taskId = String(formData.get("taskId") ?? "");

  await runProjectEval(projectId, {
    taskId: taskId || null,
    types: type && type !== "ALL" ? [type] : null,
  });

  revalidatePath(`/projects/${projectId}/eval`);
  redirect(`/projects/${projectId}/eval`);
}
