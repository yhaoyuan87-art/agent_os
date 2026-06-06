"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAgentTask } from "@/lib/agent/agent-service";

export async function runAgentAction(projectId: string, formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const allowPartial = formData.get("allowPartial") === "on";
  const executionMode = String(formData.get("executionMode") ?? "");
  const confirmWrite = formData.get("confirmWrite") === "on";

  await runAgentTask(projectId, {
    taskId: taskId || null,
    allowPartial,
    executionMode,
    confirmWrite,
  });

  revalidatePath(`/projects/${projectId}/agent`);
  redirect(`/projects/${projectId}/agent`);
}
