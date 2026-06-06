import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { EvalOutput } from "@/components/eval/eval-output";
import { runEvalAction } from "@/app/projects/[projectId]/eval/actions";
import {
  getEvalGate,
  getEvalProfile,
  listEvalResults,
} from "@/lib/eval/eval-service";
import { getProject } from "@/lib/projects/project-service";
import { listTasks } from "@/lib/tasks/task-service";

type EvalPageProps = {
  params: Promise<{ projectId: string }>;
};

const EVAL_OPTIONS = [
  ["ALL", "All"],
  ["LINT", "Lint"],
  ["TYPECHECK", "Typecheck"],
  ["UNIT_TEST", "Unit Test"],
  ["BUILD", "Build"],
];

export default async function EvalPage({ params }: EvalPageProps) {
  const { projectId } = await params;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const [results, tasks, profile, strictGate, partialGate] = await Promise.all([
    listEvalResults(project.id),
    listTasks(project.id),
    getEvalProfile(project.id),
    getEvalGate(project.id),
    getEvalGate(project.id, { allowPartial: true }),
  ]);
  const runAction = runEvalAction.bind(null, project.id);
  const gateState = strictGate.passed
    ? "READY"
    : partialGate.passed
      ? "READY_WITH_PARTIAL"
      : "BLOCKED";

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
            <h1 className="mt-4 text-3xl font-semibold text-slate-950">Eval</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-600">
              Run lint, typecheck, unit test, and build checks before Agent
              execution is introduced.
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-right text-xs text-slate-500">
            <p className="font-medium text-slate-700">Eval workspace</p>
            <p className="mt-1 max-w-sm break-all">
              {profile.workspace ?? "No valid repoPath configured"}
            </p>
            <p className="mt-2 font-medium text-slate-700">Adapter</p>
            <p className="mt-1">{profile.adapterLabel}</p>
            <p className="mt-1 text-slate-400">
              {profile.adapterId ?? "not_detected"} - {profile.targetCount} target
              {profile.targetCount === 1 ? "" : "s"}
            </p>
            {profile.targetLabels.length ? (
              <div className="mt-2 space-y-1">
                {profile.targetLabels.map((label) => (
                  <p key={label} className="break-all text-slate-500">
                    {label}
                  </p>
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <section className="rounded-md border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-950">Run Eval</h2>
          <form action={runAction} className="mt-4 grid gap-4 md:grid-cols-3">
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Type</span>
              <select
                name="type"
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
              >
                {EVAL_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-sm font-medium text-slate-700">
                Related Task
              </span>
              <select
                name="taskId"
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
              >
                <option value="">None</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-end">
              <button
                type="submit"
                className="w-full rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Run Eval
              </button>
            </div>
          </form>
        </section>

        <section className="mt-6 rounded-md border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                Agent Gate
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Agent execution should start only after Eval passes. Partial can
                be allowed explicitly when skipped checks are acceptable.
              </p>
            </div>
            <span
              className={`rounded px-2 py-1 text-xs font-semibold ${gateClass(gateState)}`}
            >
              {gateState}
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <GateSummary
              title="Strict"
              description="Requires all checks to be PASSED."
              passed={strictGate.passed}
              summary={strictGate.summary}
            />
            <GateSummary
              title="Allow Partial"
              description="Accepts PASSED or PARTIAL, but still blocks FAILED, SKIPPED, and NOT_RUN."
              passed={partialGate.passed}
              summary={partialGate.summary}
            />
          </div>
        </section>

        <section className="mt-6 grid gap-4 md:grid-cols-4">
          {["LINT", "TYPECHECK", "UNIT_TEST", "BUILD"].map((type) => {
            const latest = results.find((result) => result.type === type);
            return (
              <div
                key={type}
                className="rounded-md border border-slate-200 bg-white p-4"
              >
                <p className="text-xs font-semibold uppercase text-slate-500">
                  {type}
                </p>
                <p className={`mt-2 text-lg font-semibold ${statusClass(latest?.status)}`}>
                  {latest?.status ?? "NOT_RUN"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {latest ? formatDuration(latest.durationMs) : "No result yet"}
                </p>
              </div>
            );
          })}
        </section>

        <section className="mt-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-950">History</h2>
          {results.length ? (
            results.map((result) => (
              <article
                key={result.id}
                className="rounded-md border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-slate-950">
                      {result.type} -{" "}
                      <span className={statusClass(result.status)}>
                        {result.status}
                      </span>
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(result.createdAt)} -{" "}
                      {formatDuration(result.durationMs)}
                      {result.task ? ` - ${result.task.title}` : ""}
                    </p>
                  </div>
                  <code className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">
                    {result.command || "skipped"}
                  </code>
                </div>
                <div className="mt-4">
                  <EvalOutput output={result.output} />
                </div>
              </article>
            ))
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <h2 className="text-lg font-medium text-slate-950">
                No eval results yet
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Run the first eval to record lint, typecheck, test, or build
                output.
              </p>
            </div>
          )}
        </section>
      </main>
    </>
  );
}

function GateSummary({
  title,
  description,
  passed,
  summary,
}: {
  title: string;
  description: string;
  passed: boolean;
  summary: string;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-950">{title}</h3>
        <span
          className={`rounded px-2 py-1 text-xs font-semibold ${
            passed ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"
          }`}
        >
          {passed ? "PASS" : "BLOCK"}
        </span>
      </div>
      <p className="mt-2 text-xs text-slate-500">{description}</p>
      <p className="mt-2 text-xs text-slate-700">{summary}</p>
    </div>
  );
}

function gateClass(status: string) {
  if (status === "READY") {
    return "bg-emerald-50 text-emerald-700";
  }

  if (status === "READY_WITH_PARTIAL") {
    return "bg-amber-50 text-amber-700";
  }

  return "bg-red-50 text-red-700";
}

function statusClass(status?: string | null) {
  if (status === "PASSED") {
    return "text-emerald-700";
  }

  if (status === "FAILED") {
    return "text-red-700";
  }

  if (status === "PARTIAL" || status === "SKIPPED") {
    return "text-amber-700";
  }

  return "text-slate-500";
}

function formatDuration(durationMs?: number | null) {
  if (durationMs == null) {
    return "No duration";
  }

  if (durationMs < 1000) {
    return `${durationMs}ms`;
  }

  return `${(durationMs / 1000).toFixed(1)}s`;
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
