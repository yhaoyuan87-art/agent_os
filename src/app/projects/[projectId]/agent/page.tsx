import Link from "next/link";
import { notFound } from "next/navigation";
import { runAgentAction } from "@/app/projects/[projectId]/agent/actions";
import { AppHeader } from "@/components/layout/app-header";
import {
  formatRunDuration,
  listAgentRuns,
} from "@/lib/agent/agent-service";
import { getEvalGate } from "@/lib/eval/eval-service";
import { getProject } from "@/lib/projects/project-service";
import { listTasks } from "@/lib/tasks/task-service";

type AgentPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function AgentPage({ params }: AgentPageProps) {
  const { projectId } = await params;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const [runs, tasks, strictGate, partialGate] = await Promise.all([
    listAgentRuns(project.id),
    listTasks(project.id),
    getEvalGate(project.id),
    getEvalGate(project.id, { allowPartial: true }),
  ]);
  const runAction = runAgentAction.bind(null, project.id);

  return (
    <>
      <AppHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <Link
              href={`/projects/${project.id}`}
              className="text-sm text-slate-600 hover:text-slate-950"
            >
              Back to project
            </Link>
            <h1 className="mt-4 text-3xl font-semibold text-slate-950">
              Agent
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-600">
              Execute project tasks through a single Agent and pluggable
              execution providers.
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-right text-xs text-slate-500">
            <p className="font-medium text-slate-700">Provider</p>
            <p className="mt-1">CodexProvider</p>
            <p className="mt-2 font-medium text-slate-700">Mode</p>
            <p className="mt-1">Dry run / read only / write</p>
          </div>
        </div>

        <section className="grid gap-4 md:grid-cols-2">
          <GateCard
            title="Strict Gate"
            passed={strictGate.passed}
            summary={strictGate.summary}
          />
          <GateCard
            title="Allow Partial Gate"
            passed={partialGate.passed}
            summary={partialGate.summary}
          />
        </section>

        <section className="mt-6 rounded-md border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-950">Run Agent</h2>
          <p className="mt-1 text-sm text-slate-600">
            P5 starts with a safe execution loop. It records context, logs, and
            git diff state. Write mode requires a selected task and explicit
            confirmation.
          </p>
          <form action={runAction} className="mt-4 grid gap-4 md:grid-cols-5">
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Task</span>
              <select
                name="taskId"
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
              >
                <option value="">Auto select active task</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-slate-700">
                Execution Mode
              </span>
              <select
                name="executionMode"
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
              >
                <option value="DRY_RUN">Dry Run</option>
                <option value="CODEX_READ_ONLY">Codex Read Only</option>
                <option value="CODEX_WRITE">Codex Write</option>
              </select>
            </label>

            <label className="flex items-end gap-2 text-sm text-slate-700">
              <input
                name="allowPartial"
                type="checkbox"
                className="mb-2 h-4 w-4 rounded border-slate-300"
              />
              <span className="pb-1">Allow PARTIAL Eval gate</span>
            </label>

            <label className="flex items-end gap-2 text-sm text-slate-700">
              <input
                name="confirmWrite"
                type="checkbox"
                className="mb-2 h-4 w-4 rounded border-slate-300"
              />
              <span className="pb-1">Confirm write mode</span>
            </label>

            <div className="flex items-end">
              <button
                type="submit"
                className="w-full rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Run Agent
              </button>
            </div>
          </form>
        </section>

        <section className="mt-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-950">Run History</h2>
          {runs.length ? (
            runs.map((run) => (
              <article
                key={run.id}
                className="rounded-md border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-slate-950">
                      {run.provider} / {run.mode} -{" "}
                      <span className={statusClass(run.status)}>
                        {run.status}
                      </span>
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(run.createdAt)} - {formatRunDuration(run)}
                      {run.task ? ` - ${run.task.title}` : ""}
                    </p>
                  </div>
                  <code className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">
                    {formatRunCommand(run.status, run.command)}
                  </code>
                </div>

                <div className="mt-4">
                  <OutputPanel
                    title="Codex Result"
                    output={extractCodexResult(run.log) || run.error}
                    tone="result"
                  />
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  <OutputPanel title="Log" output={run.log || run.error} />
                  <OutputPanel title="Diff Summary" output={run.diffSummary} />
                  <OutputPanel title="Full Diff" output={run.diff} />
                </div>
              </article>
            ))
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <h2 className="text-lg font-medium text-slate-950">
                No agent runs yet
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Run the first task after Eval Gate is satisfied.
              </p>
            </div>
          )}
        </section>
      </main>
    </>
  );
}

function GateCard({
  title,
  passed,
  summary,
}: {
  title: string;
  passed: boolean;
  summary: string;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
        <span
          className={`rounded px-2 py-1 text-xs font-semibold ${
            passed ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
          }`}
        >
          {passed ? "PASS" : "BLOCK"}
        </span>
      </div>
      <p className="mt-2 text-sm text-slate-600">{summary}</p>
    </div>
  );
}

function OutputPanel({
  title,
  output,
  tone = "default",
}: {
  title: string;
  output?: string | null;
  tone?: "default" | "result";
}) {
  return (
    <div>
      <h4 className="text-sm font-semibold text-slate-700">{title}</h4>
      <pre
        className={`mt-2 max-h-80 overflow-auto rounded-md p-4 text-xs leading-5 ${
          tone === "result"
            ? "bg-emerald-50 text-emerald-950"
            : "bg-slate-950 text-slate-100"
        }`}
      >
        {output || "No output."}
      </pre>
    </div>
  );
}

function extractCodexResult(log?: string | null) {
  if (!log) {
    return null;
  }

  const start = log.indexOf("## Last Message");

  if (start === -1) {
    return null;
  }

  const contentStart = start + "## Last Message".length;
  const end = log.indexOf("## CLI Output", contentStart);
  const result = log
    .slice(contentStart, end === -1 ? undefined : end)
    .trim();

  return result || null;
}

function formatRunCommand(status: string, command?: string | null) {
  if (command) {
    return command;
  }

  if (status === "RUNNING") {
    return "running...";
  }

  if (status === "BLOCKED") {
    return "blocked";
  }

  return "pending";
}

function statusClass(status: string) {
  if (status === "COMPLETED") {
    return "text-emerald-700";
  }

  if (status === "FAILED") {
    return "text-red-700";
  }

  if (status === "BLOCKED") {
    return "text-amber-700";
  }

  return "text-slate-500";
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
