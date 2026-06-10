import Link from "next/link";
import { notFound } from "next/navigation";
import { runEvalAction } from "@/app/projects/[projectId]/eval/actions";
import { EvalOutput } from "@/components/eval/eval-output";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectModuleNav } from "@/components/projects/project-module-nav";
import {
  getEvalGate,
  getEvalProfile,
  listEvalResults,
} from "@/lib/eval/eval-service";
import { getProject } from "@/lib/projects/project-query-service";
import { reviewProjectOutcome } from "@/lib/review/project-review-service";
import { listTasks } from "@/lib/tasks/task-service";

type EvalPageProps = {
  params: Promise<{ projectId: string }>;
};

const EVAL_OPTIONS = [
  ["ALL", "全部"],
  ["LINT", "Lint"],
  ["TYPECHECK", "类型检查"],
  ["UNIT_TEST", "单元测试"],
  ["BUILD", "构建"],
];

export default async function EvalPage({ params }: EvalPageProps) {
  const { projectId } = await params;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const [results, tasks, profile, strictGate, partialGate, reviewReport] =
    await Promise.all([
      listEvalResults(project.id),
      listTasks(project.id),
      getEvalProfile(project.id),
      getEvalGate(project.id),
      getEvalGate(project.id, { allowPartial: true }),
      reviewProjectOutcome(project.id),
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
      <main className="ao-page ao-module-page flex-1">
        <div className="ao-page-header ao-enter">
          <div>
            <Link href={`/projects/${project.id}`} className="ao-back-link">
              返回项目
            </Link>
            <p className="ao-label mt-5">质量门禁</p>
            <h1 className="ao-title mt-3 text-4xl">Eval 驾驶舱</h1>
            <p className="ao-copy mt-3 max-w-3xl text-sm">
              在执行 Agent 或发布 PR 前运行 lint、类型检查、单元测试和构建检查。
            </p>
          </div>
          <div className="ao-panel max-w-md px-4 py-3 text-right text-xs text-[#99aaa1]">
            <p className="font-bold text-white">Eval 工作区</p>
            <p className="mt-1 break-all">{profile.workspace ?? "未配置有效本地仓库路径"}</p>
            <p className="mt-2 font-bold text-white">适配器</p>
            <p className="mt-1">{profile.adapterLabel}</p>
            <p className="mt-1 text-[#64746d]">
              {profile.adapterId ?? "未检测到"} · {profile.targetCount} 个目标
            </p>
          </div>
        </div>

        <ProjectModuleNav projectId={project.id} active="eval" />

        <section className="ao-v2-eval-deck ao-enter">
          <div className="ao-v2-eval-deck-copy">
            <span>QUALITY GATE</span>
            <h2>
              <span>质量先过线，</span>
              <span>Agent 再放行。</span>
            </h2>
            <p>
              Eval 把 lint、类型、测试、构建和项目自评合成门禁信号，避免任务还没验收就进入发布。
            </p>
          </div>
          <div className="ao-v2-eval-track">
            <EvalTrackItem label="严格门禁" value={strictGate.passed ? "通过" : "阻塞"} ok={strictGate.passed} />
            <EvalTrackItem label="Partial" value={partialGate.passed ? "通过" : "阻塞"} ok={partialGate.passed} />
            <EvalTrackItem label="自评分" value={String(reviewReport.score.overall)} ok={reviewReport.score.overall >= 80} />
            <EvalTrackItem label="记录" value={String(results.length)} ok={results.length > 0} />
          </div>
        </section>

        <section className="ao-panel ao-enter p-5">
          <p className="ao-label">运行</p>
          <h2 className="mt-2 text-xl font-bold text-white">运行 Eval</h2>
          <form action={runAction} className="mt-5 grid gap-4 md:grid-cols-3">
            <label className="block">
              <span className="ao-label">类型</span>
              <select name="type" className="ao-input mt-2">
                {EVAL_OPTIONS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="ao-label">关联任务</span>
              <select name="taskId" className="ao-input mt-2">
                <option value="">不关联</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="flex items-end">
              <button type="submit" className="ao-button-primary w-full">
                运行 Eval
              </button>
            </div>
          </form>
        </section>

        <section className="ao-panel mt-6 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="ao-label">Agent 准入</p>
              <h2 className="mt-2 text-xl font-bold text-white">门禁状态</h2>
              <p className="ao-copy mt-2 text-sm">
                Agent 应在 Eval 通过后执行；明确接受跳过项时，可以允许 Partial。
              </p>
            </div>
            <span className={`rounded-md border px-2 py-1 text-xs font-bold ${gateClass(gateState)}`}>
              {formatGateState(gateState)}
            </span>
          </div>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <GateSummary
              title="严格"
              description="要求所有检查都是 PASSED。"
              passed={strictGate.passed}
              summary={strictGate.summary}
            />
            <GateSummary
              title="允许 Partial"
              description="接受 PASSED 或 PARTIAL，但仍会阻塞 FAILED、SKIPPED 和 NOT_RUN。"
              passed={partialGate.passed}
              summary={partialGate.summary}
            />
          </div>
        </section>

        <section className="ao-panel mt-6 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="ao-label">Review</p>
              <h2 className="mt-2 text-xl font-bold text-white">项目自评报告</h2>
              <p className="ao-copy mt-2 max-w-3xl text-sm">
                根据当前代码、Brain、任务、Eval 和 GitHub 记录生成自评，失败项应进入修复循环。
              </p>
            </div>
            <div className="rounded-md border border-[#44f2aa]/30 bg-[#07140f] px-4 py-3 text-right text-white">
              <p className="text-xs text-[#99aaa1]">综合分</p>
              <p className="text-2xl font-bold">{reviewReport.score.overall}</p>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-4">
            <ReviewScore label="产品" value={reviewReport.score.product} />
            <ReviewScore label="自动化" value={reviewReport.score.automation} />
            <ReviewScore label="验证" value={reviewReport.score.verification} />
            <ReviewScore label="记忆" value={reviewReport.score.memory} />
          </div>

          <div className="mt-5 grid min-w-0 gap-4 lg:grid-cols-3">
            <ReviewList title="优势" items={reviewReport.strengths} empty="暂无明确优势。" />
            <ReviewList title="需要处理" items={reviewReport.issues} empty="暂无发现的问题。" />
            <ReviewList title="证据" items={reviewReport.evidence} empty="暂无证据。" />
          </div>
        </section>

        <section className="mt-6 grid gap-4 md:grid-cols-4">
          {["LINT", "TYPECHECK", "UNIT_TEST", "BUILD"].map((type) => {
            const latest = results.find((result) => result.type === type);
            return (
              <div key={type} className="ao-metric">
                <p className="ao-label">{formatEvalType(type)}</p>
                <p className={`mt-2 text-lg font-bold ${statusClass(latest?.status)}`}>
                  {formatEvalStatus(latest?.status ?? "NOT_RUN")}
                </p>
                <p className="mt-1 text-xs text-[#99aaa1]">
                  {latest ? formatDuration(latest.durationMs) : "暂无结果"}
                </p>
              </div>
            );
          })}
        </section>

        <section className="mt-6 space-y-4">
          <div>
            <p className="ao-label">记录</p>
            <h2 className="mt-1 text-xl font-bold text-white">Eval 历史</h2>
          </div>
          {results.length ? (
            results.map((result) => (
              <article key={result.id} className="ao-panel min-w-0 p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="font-bold text-white">
                      {formatEvalType(result.type)}{" "}
                      <span className={statusClass(result.status)}>
                        {formatEvalStatus(result.status)}
                      </span>
                    </h3>
                    <p className="mt-1 text-xs text-[#99aaa1]">
                      {formatDate(result.createdAt)} · {formatDuration(result.durationMs)}
                      {result.task ? ` · ${result.task.title}` : ""}
                    </p>
                  </div>
                  <code className="inline-block max-w-full break-all rounded-md border border-white/10 bg-black/40 px-2 py-1 text-xs text-[#d9f6e8]">
                    {result.command || "已跳过"}
                  </code>
                </div>
                <div className="mt-4">
                  <EvalOutput output={result.output} />
                </div>
              </article>
            ))
          ) : (
            <div className="ao-panel border-dashed px-6 py-12 text-center">
              <h2 className="text-lg font-bold text-white">暂无 Eval 结果</h2>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#99aaa1]">
                运行第一次 Eval 后，这里会记录 lint、类型检查、测试或构建输出。
              </p>
            </div>
          )}
        </section>
      </main>
    </>
  );
}

function EvalTrackItem({
  label,
  value,
  ok,
}: {
  label: string;
  value: string;
  ok: boolean;
}) {
  return (
    <div className={`ao-v2-eval-track-item ${ok ? "is-ok" : "is-warn"}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function ReviewScore({ label, value }: { label: string; value: number }) {
  return (
    <div className="ao-metric">
      <p className="ao-label">{label}</p>
      <p className="mt-2 text-2xl font-bold text-white">{value}</p>
    </div>
  );
}

function ReviewList({ title, items, empty }: { title: string; items: string[]; empty: string }) {
  return (
    <div className="rounded-md border border-white/10 bg-black/25 p-4">
      <h3 className="text-sm font-bold text-white">{title}</h3>
      {items.length ? (
        <ul className="mt-3 min-w-0 space-y-2 text-sm text-[#c6d6ce]">
          {items.map((item) => (
            <li key={item} className="break-words">
              {item}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-[#99aaa1]">{empty}</p>
      )}
    </div>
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
    <div className="rounded-md border border-white/10 bg-black/25 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold text-white">{title}</h3>
        <span
          className={`rounded-md border px-2 py-1 text-xs font-bold ${
            passed
              ? "border-[#44f2aa]/40 bg-[#44f2aa]/10 text-[#8dffc8]"
              : "border-[#ff6b7d]/40 bg-[#ff6b7d]/10 text-[#ff9aaa]"
          }`}
        >
          {passed ? "通过" : "阻塞"}
        </span>
      </div>
      <p className="mt-2 text-xs text-[#99aaa1]">{description}</p>
      <p className="mt-2 text-xs text-[#c6d6ce]">{summary}</p>
    </div>
  );
}

function gateClass(status: string) {
  if (status === "READY") {
    return "border-[#44f2aa]/40 bg-[#44f2aa]/10 text-[#8dffc8]";
  }

  if (status === "READY_WITH_PARTIAL") {
    return "border-[#ffcc66]/40 bg-[#ffcc66]/10 text-[#ffdc8a]";
  }

  return "border-[#ff6b7d]/40 bg-[#ff6b7d]/10 text-[#ff9aaa]";
}

function formatGateState(status: string) {
  const labels: Record<string, string> = {
    READY: "就绪",
    READY_WITH_PARTIAL: "部分就绪",
    BLOCKED: "阻塞",
  };

  return labels[status] ?? status;
}

function formatEvalType(type: string) {
  const labels: Record<string, string> = {
    LINT: "Lint",
    TYPECHECK: "类型检查",
    UNIT_TEST: "单元测试",
    BUILD: "构建",
  };

  return labels[type] ?? type;
}

function formatEvalStatus(status: string) {
  const labels: Record<string, string> = {
    PASSED: "通过",
    FAILED: "失败",
    PARTIAL: "部分通过",
    SKIPPED: "已跳过",
    NOT_RUN: "未运行",
  };

  return labels[status] ?? status;
}

function statusClass(status?: string | null) {
  if (status === "PASSED") {
    return "text-[#44f2aa]";
  }

  if (status === "FAILED") {
    return "text-[#ff6b7d]";
  }

  if (status === "PARTIAL" || status === "SKIPPED") {
    return "text-[#ffcc66]";
  }

  return "text-[#99aaa1]";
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
