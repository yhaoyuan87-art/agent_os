import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { runAgentAction } from "@/app/projects/[projectId]/agent/actions";
import { AgentRunHistory } from "@/components/agent/agent-run-history";
import { AgentStatusBadge } from "@/components/agent/agent-status-badge";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectModuleNav } from "@/components/projects/project-module-nav";
import { summarizeAgentRunsForClient } from "@/lib/agent/agent-run-presenter";
import { listAgentRuns } from "@/lib/agent/agent-service";
import { getEvalGate } from "@/lib/eval/eval-service";
import { getProjectSummary } from "@/lib/projects/project-query-service";
import { listTasks } from "@/lib/tasks/task-service";
import { getGitHubPublishPreview } from "@/lib/tools/tool-service";

type AgentPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function AgentPage({ params }: AgentPageProps) {
  const { projectId } = await params;
  const project = await getProjectSummary(projectId);

  if (!project) {
    notFound();
  }

  const [runs, tasks, strictGate, partialGate, publishPreview] = await Promise.all([
    listAgentRuns(project.id),
    listTasks(project.id),
    getEvalGate(project.id),
    getEvalGate(project.id, { allowPartial: true }),
    getGitHubPublishPreview(project.id),
  ]);
  const runAction = runAgentAction.bind(null, project.id);

  return (
    <>
      <AppHeader />
      <main className="ao-page ao-module-page flex-1">
        <div className="ao-page-header ao-enter">
          <div>
            <Link href={`/projects/${project.id}`} className="ao-back-link">
              返回项目
            </Link>
            <p className="ao-label mt-5">执行中枢</p>
            <h1 className="ao-title mt-3 text-4xl">Agent 工作台</h1>
            <p className="ao-copy mt-3 max-w-3xl text-sm">
              运行 Codex CLI，监督任务状态、日志、token、diff 和 PR 发布计划。
            </p>
          </div>
          <div className="w-full max-w-sm">
            <AgentStatusBadge
              activeRun={project.activeRun}
              latestRun={project.latestRun}
              totalTokens={project.totalTokens}
            />
          </div>
        </div>

        <ProjectModuleNav projectId={project.id} active="agent" />

        <section className="ao-v2-command-deck ao-enter" style={{ "--i": 1 } as CSSProperties}>
          <div className="ao-v2-command-copy">
            <span>AGENT EXECUTION DECK</span>
            <h2>
              <span>先看门禁，</span>
              <span>再放行 Agent。</span>
            </h2>
            <p>
              这里把任务、Eval、GitHub 发布计划合成一张执行仪表盘，避免盲点运行。
            </p>
          </div>
          <div className="ao-v2-command-metrics">
            <CommandMetric label="任务池" value={String(tasks.length)} tone="cyan" />
            <CommandMetric label="运行记录" value={String(runs.length)} tone="amber" />
            <CommandMetric label="严格 Eval" value={strictGate.passed ? "通过" : "阻塞"} tone={strictGate.passed ? "cyan" : "red"} />
            <CommandMetric label="PR 发布" value={publishPreview.ready ? "就绪" : "待处理"} tone={publishPreview.ready ? "cyan" : "amber"} />
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-2">
          <GateCard title="严格 Eval 门禁" passed={strictGate.passed} summary={strictGate.summary} />
          <GateCard title="允许 Partial 门禁" passed={partialGate.passed} summary={partialGate.summary} />
        </section>

        <section className="ao-panel ao-enter mt-6 p-5" style={{ "--i": 1 } as CSSProperties}>
          <p className="ao-label">运行任务</p>
          <h2 className="mt-2 text-xl font-bold text-white">启动 Agent 工作流</h2>
          <form action={runAction} className="mt-5 grid gap-4 md:grid-cols-6">
            <label className="block md:col-span-2">
              <span className="ao-label">任务</span>
              <select name="taskId" className="ao-input mt-2">
                <option value="">自动选择当前活跃任务</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}（{formatTaskStatus(task.status)}）
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="ao-label">执行模式</span>
              <select name="executionMode" className="ao-input mt-2">
                <option value="DRY_RUN">Dry Run</option>
                <option value="CODEX_READ_ONLY">Codex 只读</option>
                <option value="CODEX_WRITE">Codex 写入</option>
              </select>
            </label>

            <Checkbox name="allowPartial" label="允许 Partial Eval" />
            <Checkbox name="confirmWrite" label="授权写入" />
            <Checkbox name="runEvalAfter" label="完成后 Eval" defaultChecked />
            <Checkbox name="publishAfterEval" label="通过后创建 PR" />
            <Checkbox name="confirmPublish" label="授权 GitHub 发布" />

            <input name="draftPr" type="hidden" value="on" />

            <div className="flex items-end md:col-span-2">
              <button type="submit" className="ao-button-primary w-full">
                运行 Agent
              </button>
            </div>
          </form>
        </section>

        <section className="ao-panel ao-enter mt-6 p-5" style={{ "--i": 2 } as CSSProperties}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="ao-label">GitHub</p>
              <h2 className="mt-2 text-xl font-bold text-white">发布计划</h2>
              <p className="ao-copy mt-2 text-sm">
                仅发布预览中列出的文件，不会无脑执行 git add --all。
              </p>
            </div>
            <StatusPill ok={strictGate.passed && publishPreview.ready} okText="可发布" badText="未就绪" />
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-4">
            <ReviewItem
              label="仓库"
              value={
                publishPreview.repository
                  ? `${publishPreview.repository.owner}/${publishPreview.repository.repo}`
                  : "未检测到"
              }
            />
            <ReviewItem label="当前分支" value={publishPreview.currentBranch ?? "未知"} />
            <ReviewItem label="Eval" value={strictGate.passed ? "已通过" : strictGate.summary} />
            <ReviewItem label="可发布文件" value={String(publishPreview.changeCount)} />
          </div>

          {publishPreview.blockers.length || !strictGate.passed ? (
            <div className="mt-4 rounded-md border border-[#ffcc66]/30 bg-[#2a210b] p-4 text-sm text-[#ffe2a3]">
              <h3 className="font-bold text-[#ffcc66]">发布阻塞项</h3>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {!strictGate.passed ? <li>{strictGate.summary}</li> : null}
                {publishPreview.blockers.map((blocker) => (
                  <li key={blocker}>{blocker}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="rounded-md border border-white/10 bg-black/25 p-4">
              <h3 className="text-sm font-bold text-white">将发布的文件</h3>
              <pre className="mt-3 max-h-52 overflow-auto rounded-md bg-black/60 p-3 text-xs leading-5 text-[#d9f6e8]">
                {publishPreview.changes.length
                  ? publishPreview.changes.join("\n")
                  : "未检测到可发布改动。"}
              </pre>
            </div>

            <div className="rounded-md border border-white/10 bg-black/25 p-4">
              <h3 className="text-sm font-bold text-white">Agent 生成的 PR</h3>
              <dl className="mt-3 space-y-3 text-sm">
                <PublishPlanItem label="分支" value={publishPreview.suggestedBranch} />
                <PublishPlanItem label="标题" value={publishPreview.suggestedPrTitle} />
              </dl>
            </div>
          </div>
        </section>

        <AgentRunHistory
          projectId={project.id}
          initialRuns={summarizeAgentRunsForClient(runs).map((run) => ({
            ...run,
            createdAt: run.createdAt.toISOString(),
            startedAt: run.startedAt?.toISOString() ?? null,
            completedAt: run.completedAt?.toISOString() ?? null,
          }))}
        />
      </main>
    </>
  );
}

function Checkbox({
  name,
  label,
  defaultChecked = false,
}: {
  name: string;
  label: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex min-h-[54px] items-end gap-2 text-sm text-[#c6d6ce]">
      <input
        name={name}
        type="checkbox"
        defaultChecked={defaultChecked}
        className="mb-2 h-4 w-4 rounded border-white/20 bg-black/40"
      />
      <span className="pb-1">{label}</span>
    </label>
  );
}

function CommandMetric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "cyan" | "amber" | "red";
}) {
  return (
    <div className={`ao-v2-command-metric is-${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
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
    <div className="ao-panel p-5">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-bold text-white">{title}</h2>
        <StatusPill ok={passed} okText="通过" badText="阻塞" />
      </div>
      <p className="ao-copy mt-2 text-sm">{summary}</p>
    </div>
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

function formatTaskStatus(status: string) {
  const labels: Record<string, string> = {
    TODO: "待办",
    IN_PROGRESS: "进行中",
    BLOCKED: "阻塞",
    DONE: "完成",
    CANCELLED: "取消",
  };

  return labels[status] ?? status;
}
