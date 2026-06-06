import Link from "next/link";
import { notFound } from "next/navigation";
import {
  publishGitHubAction,
  runToolAction,
} from "@/app/projects/[projectId]/tools/actions";
import { AppHeader } from "@/components/layout/app-header";
import { getProject } from "@/lib/projects/project-service";
import {
  getGitHubPublishPreview,
  getToolHealth,
  listToolAdapters,
  listToolRuns,
} from "@/lib/tools/tool-service";

type ToolsPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function ToolsPage({ params }: ToolsPageProps) {
  const { projectId } = await params;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const [adapters, health, runs, publishPreview] = await Promise.all([
    listToolAdapters(),
    getToolHealth(project.id),
    listToolRuns(project.id),
    getGitHubPublishPreview(project.id),
  ]);
  const runAction = runToolAction.bind(null, project.id);
  const publishAction = publishGitHubAction.bind(null, project.id);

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
              Tools
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-600">
              Manage the single Agent&apos;s tool adapters. V1 includes
              filesystem, terminal, and GitHub publishing; Browser is reserved
              for V1.5.
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-right text-xs text-slate-500">
            <p className="font-medium text-slate-700">Tool Layer</p>
            <p className="mt-1">Plugin adapter registry</p>
            <p className="mt-2 font-medium text-slate-700">Project</p>
            <p className="mt-1 max-w-sm break-all">
              {project.repoPath ?? "No repoPath configured"}
            </p>
          </div>
        </div>

        <section className="rounded-md border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-950">
            Run Tool Check
          </h2>
          <form action={runAction} className="mt-4 grid gap-4 md:grid-cols-3">
            <label className="block">
              <span className="text-sm font-medium text-slate-700">Tool</span>
              <select
                name="toolId"
                className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
              >
                <option value="all">All tools</option>
                {adapters.map((adapter) => (
                  <option key={adapter.id} value={adapter.id}>
                    {adapter.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end md:col-span-2">
              <button
                type="submit"
                className="w-full rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Run Tool Check
              </button>
            </div>
          </form>
        </section>

        <section className="mt-6 rounded-md border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-950">
                GitHub Publish Review
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Review the repository, local changes, and pull request plan
                before creating a branch, commit, push, and PR.
              </p>
            </div>
            <span
              className={`rounded px-2 py-1 text-xs font-semibold ${
                publishPreview.ready
                  ? "bg-emerald-50 text-emerald-700"
                  : "bg-amber-50 text-amber-700"
              }`}
            >
              {publishPreview.ready ? "READY" : "NEEDS ATTENTION"}
            </span>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-4">
            <ReviewItem
              label="Repository"
              value={
                publishPreview.repository
                  ? `${publishPreview.repository.owner}/${publishPreview.repository.repo}`
                  : "Not detected"
              }
            />
            <ReviewItem
              label="Workspace"
              value={publishPreview.workspace ?? "No valid repoPath"}
            />
            <ReviewItem
              label="Current Branch"
              value={publishPreview.currentBranch ?? "Unknown"}
            />
            <ReviewItem
              label="Token"
              value={publishPreview.tokenConfigured ? "Configured" : "Missing"}
            />
          </div>

          {publishPreview.blockers.length ? (
            <div className="mt-4 rounded-md border border-amber-200 bg-amber-50 p-4">
              <h3 className="text-sm font-semibold text-amber-900">
                Review Blockers
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-amber-800">
                {publishPreview.blockers.map((blocker) => (
                  <li key={blocker}>{blocker}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_360px]">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-semibold text-slate-950">
                Files Included
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {publishPreview.changeCount} publishable changed item
                {publishPreview.changeCount === 1 ? "" : "s"} from git status.
              </p>
              <pre className="mt-3 max-h-56 overflow-auto rounded-md bg-slate-950 p-3 text-xs leading-5 text-slate-100">
                {publishPreview.changes.length
                  ? publishPreview.changes.join("\n")
                  : "No local changes detected."}
              </pre>
            </div>

            <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-semibold text-slate-950">
                Publish Steps
              </h3>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-600">
                {publishPreview.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          </div>

          {publishPreview.excludedChangeCount ? (
            <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-4">
              <h3 className="text-sm font-semibold text-slate-950">
                Excluded from Publish
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {publishPreview.excludedChangeCount} local/private changed item
                {publishPreview.excludedChangeCount === 1 ? "" : "s"} will not
                be staged.
              </p>
              <pre className="mt-3 max-h-48 overflow-auto rounded-md bg-slate-100 p-3 text-xs leading-5 text-slate-700">
                {publishPreview.excludedChanges.join("\n")}
              </pre>
            </div>
          ) : null}

          <form action={publishAction} className="mt-5 space-y-4">
            <div className="rounded-md border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-slate-950">
                Agent-Generated Publish Plan
              </h3>
              <dl className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                <PublishPlanItem
                  label="Branch"
                  value={publishPreview.suggestedBranch}
                />
                <PublishPlanItem
                  label="Base"
                  value={publishPreview.baseBranch}
                />
                <PublishPlanItem
                  label="Commit"
                  value={publishPreview.suggestedCommitMessage}
                />
                <PublishPlanItem
                  label="Pull Request"
                  value={publishPreview.suggestedPrTitle}
                />
              </dl>
              <div className="mt-4">
                <p className="text-xs font-semibold uppercase text-slate-500">
                  Pull Request Body
                </p>
                <pre className="mt-2 whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-sm leading-6 text-slate-700">
                  {publishPreview.suggestedPrBody}
                </pre>
              </div>
            </div>

            <input name="branchName" type="hidden" value={publishPreview.suggestedBranch} />
            <input name="baseBranch" type="hidden" value={publishPreview.baseBranch} />
            <input
              name="commitMessage"
              type="hidden"
              value={publishPreview.suggestedCommitMessage}
            />
            <input name="prTitle" type="hidden" value={publishPreview.suggestedPrTitle} />
            <input name="prBody" type="hidden" value={publishPreview.suggestedPrBody} />

            <details className="rounded-md border border-slate-200 bg-slate-50 p-4">
              <summary className="cursor-pointer text-sm font-semibold text-slate-800">
                Edit publish details
              </summary>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <label className="block">
                  <span className="text-sm font-medium text-slate-700">
                    Branch
                  </span>
                  <input
                    name="branchName"
                    defaultValue={publishPreview.suggestedBranch}
                    className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
                  />
                </label>

                <label className="block">
                  <span className="text-sm font-medium text-slate-700">
                    Base Branch
                  </span>
                  <input
                    name="baseBranch"
                    defaultValue={publishPreview.baseBranch}
                    className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
                  />
                </label>

                <label className="block md:col-span-2">
                  <span className="text-sm font-medium text-slate-700">
                    Commit Message
                  </span>
                  <input
                    name="commitMessage"
                    defaultValue={publishPreview.suggestedCommitMessage}
                    className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
                  />
                </label>

                <label className="block md:col-span-2">
                  <span className="text-sm font-medium text-slate-700">
                    Pull Request Title
                  </span>
                  <input
                    name="prTitle"
                    defaultValue={publishPreview.suggestedPrTitle}
                    className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
                  />
                </label>

                <label className="block md:col-span-2">
                  <span className="text-sm font-medium text-slate-700">
                    Pull Request Body
                  </span>
                  <textarea
                    name="prBody"
                    defaultValue={publishPreview.suggestedPrBody}
                    rows={7}
                    className="mt-2 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
                  />
                </label>
              </div>
            </details>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  name="draft"
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>Create draft PR</span>
              </label>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  required
                  name="confirm"
                  type="checkbox"
                  className="h-4 w-4 rounded border-slate-300"
                />
                <span>I reviewed this plan and approve publishing</span>
              </label>

              <button
                type="submit"
                disabled={!publishPreview.ready}
                className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Publish Agent PR
              </button>
            </div>
          </form>
        </section>

        <section className="mt-6 grid gap-4 md:grid-cols-3">
          {health.map((adapter) => (
            <article
              key={adapter.id}
              className="rounded-md border border-slate-200 bg-white p-5"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-950">
                    {adapter.label}
                  </h2>
                  <p className="mt-1 text-sm text-slate-600">
                    {adapter.description}
                  </p>
                </div>
                <span
                  className={`rounded px-2 py-1 text-xs font-semibold ${statusClass(
                    adapter.latestRun?.status,
                  )}`}
                >
                  {adapter.latestRun?.status ?? "NOT_RUN"}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {adapter.capabilities.map((capability) => (
                  <span
                    key={capability}
                    className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-600"
                  >
                    {capability}
                  </span>
                ))}
              </div>
              <p className="mt-4 text-xs text-slate-500">
                Last check:{" "}
                {adapter.latestRun
                  ? `${formatDate(adapter.latestRun.createdAt)} - ${formatDuration(
                      adapter.latestRun.durationMs,
                    )}`
                  : "not run yet"}
              </p>
            </article>
          ))}
        </section>

        <section className="mt-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-950">History</h2>
          {runs.length ? (
            runs.map((run) => (
              <article
                key={run.id}
                className="rounded-md border border-slate-200 bg-white p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="font-semibold text-slate-950">
                      {run.toolId} -{" "}
                      <span className={statusTextClass(run.status)}>
                        {run.status}
                      </span>
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {formatDate(run.createdAt)} -{" "}
                      {formatDuration(run.durationMs)}
                    </p>
                  </div>
                  <code className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-700">
                    {run.command ?? "no command"}
                  </code>
                </div>
                <pre className="mt-4 max-h-80 overflow-auto rounded-md bg-slate-950 p-4 text-xs leading-5 text-slate-100">
                  {run.output ?? "No output."}
                </pre>
              </article>
            ))
          ) : (
            <div className="rounded-md border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
              <h2 className="text-lg font-medium text-slate-950">
                No tool checks yet
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
                Run the first tool check to verify project integrations.
              </p>
            </div>
          )}
        </section>
      </main>
    </>
  );
}

function statusClass(status?: string) {
  if (status === "PASSED") {
    return "bg-emerald-50 text-emerald-700";
  }

  if (status === "PARTIAL") {
    return "bg-amber-50 text-amber-700";
  }

  if (status === "FAILED") {
    return "bg-red-50 text-red-700";
  }

  return "bg-slate-100 text-slate-500";
}

function statusTextClass(status: string) {
  if (status === "PASSED") {
    return "text-emerald-700";
  }

  if (status === "PARTIAL") {
    return "text-amber-700";
  }

  if (status === "FAILED") {
    return "text-red-700";
  }

  return "text-slate-500";
}

function ReviewItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
      <p className="mt-1 break-all text-sm font-medium text-slate-800">
        {value}
      </p>
    </div>
  );
}

function PublishPlanItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase text-slate-500">
        {label}
      </dt>
      <dd className="mt-1 break-all font-medium text-slate-900">{value}</dd>
    </div>
  );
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
