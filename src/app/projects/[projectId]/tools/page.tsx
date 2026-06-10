import Link from "next/link";
import { notFound } from "next/navigation";
import {
  publishGitHubAction,
  runToolAction,
} from "@/app/projects/[projectId]/tools/actions";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectModuleNav } from "@/components/projects/project-module-nav";
import { ToolRunHistory } from "@/components/tools/tool-run-history";
import { getProject } from "@/lib/projects/project-query-service";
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
      <main className="ao-page ao-module-page flex-1">
        <div className="ao-page-header ao-enter">
          <div>
            <Link href={`/projects/${project.id}`} className="ao-back-link">
              返回项目
            </Link>
            <p className="ao-label mt-5">插件与发布</p>
            <h1 className="ao-title mt-3 text-4xl">工具控制台</h1>
            <p className="ao-copy mt-3 max-w-3xl text-sm">
              检查文件系统、终端、GitHub 发布能力，并在发布前确认准确的变更范围。
            </p>
          </div>
          <div className="ao-panel max-w-md px-4 py-3 text-right text-xs text-[#99aaa1]">
            <p className="font-bold text-white">项目路径</p>
            <p className="mt-1 break-all">{project.repoPath ?? "未配置本地仓库路径"}</p>
          </div>
        </div>

        <ProjectModuleNav projectId={project.id} active="tools" />

        <section className="ao-v2-tool-deck ao-enter">
          <div className="ao-v2-tool-deck-copy">
            <span>RELEASE CONTROL</span>
            <h2>
              <span>先看变更范围，</span>
              <span>再发布 PR。</span>
            </h2>
            <p>
              工具页不是表单仓库。这里把插件健康、GitHub token、待发布文件和发布步骤压成一张可审查的控制屏。
            </p>
          </div>
          <div className="ao-v2-tool-deck-metrics">
            <ToolDeckMetric label="适配器" value={String(adapters.length)} />
            <ToolDeckMetric label="检查记录" value={String(runs.length)} tone="amber" />
            <ToolDeckMetric label="待发布" value={String(publishPreview.changeCount)} />
            <ToolDeckMetric label="状态" value={publishPreview.ready ? "就绪" : "处理"} tone={publishPreview.ready ? "cyan" : "red"} />
          </div>
        </section>

        <section className="ao-panel ao-enter ao-v2-tool-console p-5">
          <p className="ao-label">健康检查</p>
          <h2 className="mt-2 text-xl font-bold text-white">运行工具检查</h2>
          <form action={runAction} className="mt-5 grid gap-4 md:grid-cols-3">
            <label className="block">
              <span className="ao-label">工具</span>
              <select name="toolId" className="ao-input mt-2">
                <option value="all">全部工具</option>
                {adapters.map((adapter) => (
                  <option key={adapter.id} value={adapter.id}>
                    {adapter.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end md:col-span-2">
              <button type="submit" className="ao-button-primary w-full">
                运行检查
              </button>
            </div>
          </form>
        </section>

        <section className="ao-panel ao-enter ao-v2-release-theater mt-6 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="ao-label">GitHub</p>
              <h2 className="mt-2 text-xl font-bold text-white">发布检查</h2>
              <p className="ao-copy mt-2 text-sm">
                创建分支、提交、推送和 PR 前，先检查仓库、token、本地改动和发布计划。
              </p>
            </div>
            <StatusPill ok={publishPreview.ready} okText="可发布" badText="需要处理" />
          </div>

          <div className="ao-v2-release-readiness mt-5 grid gap-4 md:grid-cols-4">
            <ReviewItem
              label="仓库"
              value={
                publishPreview.repository
                  ? `${publishPreview.repository.owner}/${publishPreview.repository.repo}`
                  : "未检测到"
              }
            />
            <ReviewItem label="工作区" value={publishPreview.workspace ?? "没有有效路径"} />
            <ReviewItem label="当前分支" value={publishPreview.currentBranch ?? "未知"} />
            <ReviewItem label="Token" value={publishPreview.tokenConfigured ? "已配置" : "缺失"} />
          </div>

          {publishPreview.blockers.length ? (
            <div className="mt-4 rounded-md border border-[#ffcc66]/30 bg-[#2a210b] p-4 text-sm text-[#ffe2a3]">
              <h3 className="font-bold text-[#ffcc66]">阻塞项</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {publishPreview.blockers.map((blocker) => (
                  <li key={blocker}>{blocker}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="ao-v2-release-matrix mt-4 grid gap-4 lg:grid-cols-[1fr_360px]">
            <div className="rounded-md border border-white/10 bg-black/25 p-4">
              <h3 className="text-sm font-bold text-white">将发布的文件</h3>
              <p className="mt-1 text-xs text-[#99aaa1]">
                git status 中共有 {publishPreview.changeCount} 个可发布改动。
              </p>
              <pre className="mt-3 max-h-56 overflow-auto rounded-md bg-black/60 p-3 text-xs leading-5 text-[#d9f6e8]">
                {publishPreview.changes.length
                  ? publishPreview.changes.join("\n")
                  : "未检测到本地改动。"}
              </pre>
            </div>

            <div className="rounded-md border border-white/10 bg-black/25 p-4">
              <h3 className="text-sm font-bold text-white">发布步骤</h3>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-[#c6d6ce]">
                {publishPreview.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
          </div>

          {publishPreview.excludedChangeCount ? (
            <div className="mt-4 rounded-md border border-white/10 bg-black/25 p-4">
              <h3 className="text-sm font-bold text-white">不会发布的本地改动</h3>
              <p className="mt-1 text-xs text-[#99aaa1]">
                {publishPreview.excludedChangeCount} 个私有或无关改动不会被 stage。
              </p>
              <pre className="mt-3 max-h-48 overflow-auto rounded-md bg-black/60 p-3 text-xs leading-5 text-[#d9f6e8]">
                {publishPreview.excludedChanges.join("\n")}
              </pre>
            </div>
          ) : null}

          <form action={publishAction} className="mt-5 space-y-4">
            <div className="rounded-md border border-white/10 bg-black/25 p-4">
              <h3 className="text-sm font-bold text-white">Agent 生成的发布计划</h3>
              <dl className="mt-3 grid gap-3 text-sm md:grid-cols-2">
                <PublishPlanItem label="分支" value={publishPreview.suggestedBranch} />
                <PublishPlanItem label="目标分支" value={publishPreview.baseBranch} />
                <PublishPlanItem label="提交信息" value={publishPreview.suggestedCommitMessage} />
                <PublishPlanItem label="Pull Request" value={publishPreview.suggestedPrTitle} />
              </dl>
              <div className="mt-4">
                <p className="ao-label">Pull Request 内容</p>
                <pre className="mt-2 whitespace-pre-wrap rounded-md bg-black/50 p-3 text-sm leading-6 text-[#c6d6ce]">
                  {publishPreview.suggestedPrBody}
                </pre>
              </div>
            </div>

            <details className="rounded-md border border-white/10 bg-black/25 p-4">
              <summary className="cursor-pointer text-sm font-bold text-white">
                编辑发布详情
              </summary>
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <Field name="branchName" label="分支" defaultValue={publishPreview.suggestedBranch} />
                <Field name="baseBranch" label="目标分支" defaultValue={publishPreview.baseBranch} />
                <Field
                  name="commitMessage"
                  label="提交信息"
                  defaultValue={publishPreview.suggestedCommitMessage}
                  span
                />
                <Field
                  name="prTitle"
                  label="Pull Request 标题"
                  defaultValue={publishPreview.suggestedPrTitle}
                  span
                />
                <label className="block md:col-span-2">
                  <span className="ao-label">Pull Request 内容</span>
                  <textarea
                    name="prBody"
                    defaultValue={publishPreview.suggestedPrBody}
                    rows={7}
                    className="ao-input mt-2"
                  />
                </label>
              </div>
            </details>

            <div className="flex flex-wrap items-center justify-between gap-4">
              <label className="flex items-center gap-2 text-sm text-[#c6d6ce]">
                <input name="draft" type="checkbox" className="h-4 w-4 rounded border-white/20 bg-black/40" />
                <span>创建 draft PR</span>
              </label>

              <label className="flex items-center gap-2 text-sm text-[#c6d6ce]">
                <input
                  required
                  name="confirm"
                  type="checkbox"
                  className="h-4 w-4 rounded border-white/20 bg-black/40"
                />
                <span>已检查计划并授权发布</span>
              </label>

              <button
                type="submit"
                disabled={!publishPreview.ready}
                className="ao-button-primary disabled:cursor-not-allowed disabled:opacity-40"
              >
                发布 Agent PR
              </button>
            </div>
          </form>
        </section>

        <section className="ao-v2-adapter-grid mt-6 grid gap-4 md:grid-cols-3">
          {health.map((adapter) => (
            <article key={adapter.id} className="ao-card-link p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-white">{adapter.label}</h2>
                  <p className="ao-copy mt-1 text-sm">{adapter.description}</p>
                </div>
                <span className={`rounded-md border px-2 py-1 text-xs font-bold ${statusClass(adapter.latestRun?.status)}`}>
                  {formatToolStatus(adapter.latestRun?.status ?? "NOT_RUN")}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {adapter.capabilities.map((capability) => (
                  <span key={capability} className="ao-chip">
                    {capability}
                  </span>
                ))}
              </div>
              <p className="mt-4 text-xs text-[#99aaa1]">
                最近检查：
                {adapter.latestRun
                  ? `${formatDate(adapter.latestRun.createdAt)} · ${formatDuration(adapter.latestRun.durationMs)}`
                  : "尚未运行"}
              </p>
            </article>
          ))}
        </section>

        <ToolRunHistory
          projectId={project.id}
          initialRuns={runs.map((run) => ({
            ...run,
            createdAt: run.createdAt.toISOString(),
          }))}
        />
      </main>
    </>
  );
}

function ToolDeckMetric({
  label,
  value,
  tone = "cyan",
}: {
  label: string;
  value: string;
  tone?: "cyan" | "amber" | "red";
}) {
  return (
    <div className={`ao-v2-tool-deck-metric is-${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function Field({
  name,
  label,
  defaultValue,
  span = false,
}: {
  name: string;
  label: string;
  defaultValue: string;
  span?: boolean;
}) {
  return (
    <label className={`block ${span ? "md:col-span-2" : ""}`}>
      <span className="ao-label">{label}</span>
      <input name={name} defaultValue={defaultValue} className="ao-input mt-2" />
    </label>
  );
}

function StatusPill({ ok, okText, badText }: { ok: boolean; okText: string; badText: string }) {
  return (
    <span
      className={`rounded-md border px-2 py-1 text-xs font-bold ${
        ok
          ? "border-[#44f2aa]/40 bg-[#44f2aa]/10 text-[#8dffc8]"
          : "border-[#ffcc66]/40 bg-[#ffcc66]/10 text-[#ffdc8a]"
      }`}
    >
      {ok ? okText : badText}
    </span>
  );
}

function statusClass(status?: string) {
  if (status === "PASSED") {
    return "border-[#44f2aa]/40 bg-[#44f2aa]/10 text-[#8dffc8]";
  }

  if (status === "PARTIAL") {
    return "border-[#ffcc66]/40 bg-[#ffcc66]/10 text-[#ffdc8a]";
  }

  if (status === "FAILED") {
    return "border-[#ff6b7d]/40 bg-[#ff6b7d]/10 text-[#ff9aaa]";
  }

  return "border-white/10 bg-white/[0.035] text-[#99aaa1]";
}

function formatToolStatus(status: string) {
  const labels: Record<string, string> = {
    PASSED: "通过",
    FAILED: "失败",
    PARTIAL: "部分通过",
    NOT_RUN: "未运行",
  };

  return labels[status] ?? status;
}

function ReviewItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="ao-metric">
      <p className="ao-label">{label}</p>
      <p className="mt-2 break-all text-sm font-bold text-white">{value}</p>
    </div>
  );
}

function PublishPlanItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="ao-label">{label}</dt>
      <dd className="mt-1 break-all font-bold text-white">{value}</dd>
    </div>
  );
}

function formatDuration(durationMs?: number | null) {
  if (durationMs == null) {
    return "无耗时";
  }

  if (durationMs < 1000) {
    return `${durationMs}ms`;
  }

  return `${(durationMs / 1000).toFixed(1)}s`;
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}
