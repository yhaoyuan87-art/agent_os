import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties } from "react";
import { deleteProjectAction } from "@/app/projects/actions";
import { AgentStatusBadge } from "@/components/agent/agent-status-badge";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectRuntimePanel } from "@/components/runtime/project-runtime-panel";
import { getProjectSummary } from "@/lib/projects/project-query-service";
import { getProjectRuntimeStatus } from "@/lib/runtime/project-runtime-service";

type ProjectPageProps = {
  params: Promise<{ projectId: string }>;
};

const modules = [
  { label: "启动", code: "PM", signal: "确认产品意图", detail: "追问需求、抗压测试、推荐技术栈。", href: "startup", image: "/agentos-art-v2/hero-cinematic-01.webp" },
  { label: "Brain", code: "BR", signal: "沉淀项目记忆", detail: "维护 PRD、架构、路线图、Backlog 和 ADR。", href: "brain", image: "/agentos-art-v2/hero-brain-library.webp" },
  { label: "任务", code: "TS", signal: "生成执行队列", detail: "把目标拆成可验收、可批次推进的任务。", href: "tasks", image: "/agentos-art-v2/poster-tasks.png" },
  { label: "Agent", code: "AG", signal: "执行代码改造", detail: "调用 Codex CLI 跑任务、写代码、记录日志。", href: "agent", image: "/agentos-art-v2/hero-agent-control-room.webp" },
  { label: "Eval", code: "EV", signal: "质量门禁", detail: "运行 lint、类型、测试、构建和结果 review。", href: "eval", image: "/agentos-art-v2/hero-eval-theater.png" },
  { label: "工具", code: "TL", signal: "发布与插件", detail: "检查文件系统、终端、GitHub 发布范围。", href: "tools", image: "/agentos-art-v2/hero-github-pr-theater.webp" },
  { label: "修复", code: "RP", signal: "自愈回路", detail: "阻塞时让 AgentOS 尝试修复自身或项目。", href: "repair", image: "/agentos-art-v2/state-blocked.png" },
  { label: "运行", code: "RT", signal: "打开成品", detail: "启动项目命令并打开本地 URL 供 review。", href: "runtime", image: "/agentos-art-v2/hero-command-map.png" },
];

export default async function ProjectPage({ params }: ProjectPageProps) {
  const { projectId } = await params;
  const project = await getProjectSummary(projectId);

  if (!project) {
    notFound();
  }

  const [runtime] = await Promise.all([getProjectRuntimeStatus(project.id)]);
  const deleteAction = deleteProjectAction.bind(null, project.id);

  return (
    <>
      <AppHeader />
      <main className="ao-page flex-1">
        <Link href="/projects" className="text-sm font-bold text-[#6d7169] hover:text-[#171715]">
          返回项目列表
        </Link>

        <section className="ao-v2-dossier mt-5">
          <div className="ao-v2-dossier-cover">
            <div className="relative z-10 max-w-5xl">
              <p className="ao-v2-dossier-label">PROJECT DOSSIER / 本地产品工厂</p>
              <h1 className="ao-v2-dossier-title">
                {project.name}
              </h1>
              <p className="ao-v2-dossier-copy">
                {project.description || "暂无描述。"}
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href={`/projects/${project.id}/startup`} className="ao-v2-button ao-v2-button-primary">
                  启动产品流程
                </Link>
                <Link href={`/projects/${project.id}/agent`} className="ao-v2-button">
                  打开 Agent
                </Link>
                <Link href={`/projects/${project.id}/tasks`} className="ao-v2-button">
                  查看任务
                </Link>
                <Link href={`/projects/${project.id}/edit`} className="ao-v2-button">
                  编辑项目
                </Link>
              </div>
            </div>
            <div className="ao-v2-dossier-art">
              <Image
                src="/agentos-art-v2/hero-cinematic-01.webp"
                alt="项目工作流封面"
                width={900}
                height={640}
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <aside className="ao-v2-instrument ao-enter" style={{ "--i": 1 } as CSSProperties}>
            <p className="text-sm font-semibold text-[#94d5cf]">运行状态</p>
            <strong className="mt-4 block text-4xl font-bold text-white">
              {formatProjectStatus(project.status)}
            </strong>
            <div className="mt-5">
              <AgentStatusBadge
                activeRun={project.activeRun}
                latestRun={project.latestRun}
                totalTokens={project.totalTokens}
              />
            </div>
            <dl className="mt-5 grid gap-3 text-sm">
              <InfoLine label="Slug" value={project.slug} />
              <InfoLine label="累计 Token" value={formatNumber(project.totalTokens)} />
              <InfoLine label="更新时间" value={formatDate(project.updatedAt)} />
            </dl>
          </aside>
        </section>

        <section className="ao-v2-module-flow ao-v2-module-flow--detail mt-5" aria-label="项目模块流水线">
          {modules.map((item, index) => (
            <Link
              key={item.href}
              href={`/projects/${project.id}/${item.href}`}
              className="ao-v2-module-station ao-enter group"
              style={{ "--i": index + 2 } as CSSProperties}
            >
              <Image src={item.image} alt="" width={420} height={280} className="ao-v2-module-station-image" />
              <div className="ao-v2-module-station-mark">
                <span>{String(index + 1).padStart(2, "0")}</span>
                <b>{item.code}</b>
              </div>
              <div className="ao-v2-module-station-body">
                <small>{item.signal}</small>
                <h2>{item.label}</h2>
                <p>{item.detail}</p>
              </div>
              {index < modules.length - 1 ? <i className="ao-v2-module-station-line" /> : null}
            </Link>
          ))}
        </section>

        <div className="mt-5">
          <ProjectRuntimePanel projectId={project.id} initialRuntime={runtime} />
        </div>

        <section className="ao-shell mt-5 p-6">
          <div className="grid gap-5 md:grid-cols-2">
            <InfoBlock label="本地仓库路径" value={project.repoPath || "未关联"} />
            <InfoBlock label="GitHub URL" value={project.githubRepoUrl || "未关联"} />
          </div>
          <form action={deleteAction} className="mt-6 border-t border-black/10 pt-5">
            <button type="submit" className="ao-button-danger">
              删除项目
            </button>
          </form>
        </section>
      </main>
    </>
  );
}

function InfoLine({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/12 bg-white/[0.06] p-3">
      <dt className="text-xs font-bold text-white/52">{label}</dt>
      <dd className="mt-1 break-all font-semibold text-white">{value}</dd>
    </div>
  );
}

function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-bold text-[#6d7169]">{label}</dt>
      <dd className="mt-2 break-all rounded-xl border border-black/10 bg-white/58 px-3 py-2 text-sm text-[#353832]">
        {value}
      </dd>
    </div>
  );
}

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("zh-CN").format(value);
}

function formatProjectStatus(status: string) {
  const labels: Record<string, string> = {
    ACTIVE: "启用",
    ARCHIVED: "归档",
  };

  return labels[status] ?? status;
}
