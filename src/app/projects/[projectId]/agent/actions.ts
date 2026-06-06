"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { runAgentTask } from "@/lib/agent/agent-service";
import { getEvalGate, runProjectEval } from "@/lib/eval/eval-service";
import {
  getGitHubPublishPreview,
  publishProjectToGitHub,
} from "@/lib/tools/tool-service";

export async function runAgentAction(projectId: string, formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const allowPartial = formData.get("allowPartial") === "on";
  const executionMode = String(formData.get("executionMode") ?? "");
  const confirmWrite = formData.get("confirmWrite") === "on";
  const runEvalAfter = formData.get("runEvalAfter") === "on";
  const publishAfterEval = formData.get("publishAfterEval") === "on";
  const confirmPublish = formData.get("confirmPublish") === "on";
  const draftPr = formData.get("draftPr") === "on";

  const run = await runAgentTask(projectId, {
    taskId: taskId || null,
    allowPartial,
    executionMode,
    confirmWrite,
  });

  if (runEvalAfter && run.status === "COMPLETED") {
    await runProjectEval(projectId, {
      taskId: run.taskId,
    });
  }

  if (publishAfterEval && confirmPublish && run.status === "COMPLETED") {
    const gate = await getEvalGate(projectId, { allowPartial });

    if (gate.passed) {
      const preview = await getGitHubPublishPreview(projectId);

      await publishProjectToGitHub(projectId, {
        branchName: preview.suggestedBranch,
        commitMessage: preview.suggestedCommitMessage,
        prTitle: preview.suggestedPrTitle,
        prBody: preview.suggestedPrBody,
        baseBranch: preview.baseBranch,
        draft: draftPr,
        confirm: true,
      });
    }
  }

  revalidatePath(`/projects/${projectId}/agent`);
  revalidatePath(`/projects/${projectId}/eval`);
  revalidatePath(`/projects/${projectId}/tools`);
  redirect(`/projects/${projectId}/agent`);
}
