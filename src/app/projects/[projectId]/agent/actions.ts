"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  attemptAgentAutoRepairAndRetry,
  formatAgentEvalFailure,
} from "@/lib/agent/agent-auto-repair-service";
import { runAgentTask } from "@/lib/agent/agent-service";
import {
  EVAL_STATUSES,
  getEvalGate,
  runProjectEval,
} from "@/lib/eval/eval-service";
import {
  getGitHubPublishPreview,
  publishProjectToGitHub,
} from "@/lib/tools/tool-service";
import { updateTaskStatus } from "@/lib/tasks/task-service";

type AgentActionRun = {
  status: string;
  taskId: string | null;
  error?: string | null;
  log?: string | null;
};

export async function runAgentAction(projectId: string, formData: FormData) {
  const taskId = String(formData.get("taskId") ?? "");
  const allowPartial = formData.get("allowPartial") === "on";
  const executionMode = String(formData.get("executionMode") ?? "");
  const confirmWrite = formData.get("confirmWrite") === "on";
  const runEvalAfter = formData.get("runEvalAfter") === "on";
  const publishAfterEval = formData.get("publishAfterEval") === "on";
  const confirmPublish = formData.get("confirmPublish") === "on";
  const draftPr = formData.get("draftPr") === "on";

  if (taskId) {
    await updateTaskStatus(
      projectId,
      taskId,
      "IN_PROGRESS",
      "AgentOS 已开始执行这个任务。",
    );
  }

  let run: AgentActionRun = await runAgentTask(projectId, {
    taskId: taskId || null,
    allowPartial,
    executionMode,
    confirmWrite,
  });

  if (run.status !== "COMPLETED") {
    const repaired = await attemptAgentAutoRepairAndRetry({
      projectId,
      originalTaskId: run.taskId,
      reason: run.error ?? run.log ?? "Agent run failed.",
      allowPartial,
      executionMode,
      confirmWrite,
    });

    if (repaired) {
      run = repaired;
    } else if (run.taskId) {
      await updateTaskStatus(
        projectId,
        run.taskId,
        "BLOCKED",
        run.error ?? run.log ?? "Agent 执行失败，且自动修复没有完成。",
      );
    }
  }

  let evalPassed = false;

  if (runEvalAfter && run.status === "COMPLETED") {
    const evalResults = await runProjectEval(projectId, {
      taskId: run.taskId,
    });
    const failedEvalResults = evalResults.filter(
      (result) => result.status !== EVAL_STATUSES.PASSED,
    );

    if (failedEvalResults.length) {
      const repaired = await attemptAgentAutoRepairAndRetry({
        projectId,
        originalTaskId: run.taskId,
        reason: formatAgentEvalFailure(failedEvalResults),
        allowPartial,
        executionMode,
        confirmWrite,
      });

      if (repaired) {
        run = repaired;
        const retryEvalResults = await runProjectEval(projectId, {
          taskId: run.taskId,
        });
        const retryFailedEvalResults = retryEvalResults.filter(
          (result) => result.status !== EVAL_STATUSES.PASSED,
        );

        if (retryFailedEvalResults.length && run.taskId) {
          await updateTaskStatus(
            projectId,
            run.taskId,
            "BLOCKED",
            formatAgentEvalFailure(retryFailedEvalResults),
          );
        } else {
          evalPassed = true;
        }
      } else if (run.taskId) {
        await updateTaskStatus(
          projectId,
          run.taskId,
          "BLOCKED",
          formatAgentEvalFailure(failedEvalResults),
        );
      }
    } else {
      evalPassed = true;
    }
  }

  if (run.status === "COMPLETED" && run.taskId && (!runEvalAfter || evalPassed)) {
    await updateTaskStatus(
      projectId,
      run.taskId,
      "DONE",
      runEvalAfter
        ? "Agent 执行完成，并且 Eval 已通过。"
        : "Agent 执行完成；本次没有要求自动运行 Eval。",
    );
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
