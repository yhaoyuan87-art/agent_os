import Link from "next/link";
import { notFound } from "next/navigation";
import {
  createAdrDocumentAction,
  updateBrainDocumentAction,
} from "@/app/projects/[projectId]/brain/actions";
import { MarkdownPreview } from "@/components/brain/markdown-preview";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectModuleNav } from "@/components/projects/project-module-nav";
import {
  getBrainWorkspace,
  initializeBrain,
} from "@/lib/brain/brain-service";
import { getProject } from "@/lib/projects/project-query-service";

type BrainPageProps = {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ doc?: string }>;
};

export default async function BrainPage({
  params,
  searchParams,
}: BrainPageProps) {
  const { projectId } = await params;
  const { doc } = await searchParams;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const documents = await initializeBrain(project.id);
  const selectedDocument =
    documents.find((document) => document.id === doc) ?? documents[0];
  const brainWorkspace = await getBrainWorkspace(project.id);
  const saveAction = updateBrainDocumentAction.bind(
    null,
    project.id,
    selectedDocument.id,
  );
  const createAdrAction = createAdrDocumentAction.bind(null, project.id);

  return (
    <>
      <AppHeader />
      <main className="ao-page ao-module-page flex-1">
        <div className="ao-page-header ao-enter">
          <div>
            <Link href={`/projects/${project.id}`} className="ao-back-link">
              返回项目
            </Link>
            <p className="ao-label mt-5">项目记忆</p>
            <h1 className="ao-title mt-3 text-4xl">Brain 文档库</h1>
            <p className="ao-copy mt-3 max-w-3xl text-sm">
              PRD、架构、路线图、Backlog 和 ADR 都以 Markdown 保存，数据库只记录文档索引。
            </p>
          </div>
          <div className="ao-panel max-w-md px-4 py-3 text-right text-xs text-[#99aaa1]">
            <p className="font-bold text-white">Brain 根目录</p>
            <p className="mt-1 break-all">{brainWorkspace}</p>
          </div>
        </div>

        <ProjectModuleNav projectId={project.id} active="brain" />

        <section className="ao-v2-brain-topology ao-enter">
          {[
            ["PRD", "产品意图", "定义目标用户、核心问题和验收边界。"],
            ["ARCH", "架构判断", "记录技术栈、模块边界和关键取舍。"],
            ["ROAD", "路线图", "把愿景拆成阶段和批次节奏。"],
            ["BACK", "任务池", "沉淀未执行、待拆分和后续增强项。"],
            ["ADR", "决策记录", "保存重要选择，避免 Agent 丢上下文。"],
          ].map(([code, title, copy], index) => (
            <div key={code} className="ao-v2-brain-node">
              <span>{String(index + 1).padStart(2, "0")}</span>
              <strong>{code}</strong>
              <h2>{title}</h2>
              <p>{copy}</p>
            </div>
          ))}
        </section>

        <div className="ao-v2-brain-lab grid gap-6 lg:grid-cols-[280px_1fr]">
          <aside className="ao-v2-brain-index space-y-4">
            <div className="ao-panel ao-enter p-3">
              <p className="ao-label px-2 py-1">文档</p>
              <nav className="mt-2 space-y-1">
                {documents.map((document) => (
                  <Link
                    key={document.id}
                    href={`/projects/${project.id}/brain?doc=${document.id}`}
                    className={`block rounded-md border px-3 py-2 text-sm transition ${
                      document.id === selectedDocument.id
                        ? "border-[#44f2aa]/50 bg-[#44f2aa]/12 font-bold text-white"
                        : "border-transparent text-[#c6d6ce] hover:border-white/10 hover:bg-white/[0.04]"
                    }`}
                  >
                    <span className="block">{document.title}</span>
                    <span className="mt-0.5 block truncate text-xs opacity-70">
                      v{document.version} · {document.path}
                    </span>
                  </Link>
                ))}
              </nav>
            </div>

            <form action={createAdrAction} className="ao-panel ao-enter p-4">
              <h2 className="text-sm font-bold text-white">新建 ADR</h2>
              <input
                required
                name="title"
                className="ao-input mt-3"
                placeholder="决策标题"
              />
              <button type="submit" className="ao-button-primary mt-3 w-full">
                创建 ADR
              </button>
            </form>
          </aside>

          <section className="grid gap-6 xl:grid-cols-2">
            <form key={selectedDocument.id} action={saveAction} className="ao-panel ao-enter ao-v2-brain-editor">
              <div className="border-b border-white/10 px-4 py-3">
                <h2 className="font-bold text-white">编辑 {selectedDocument.title}</h2>
                <p className="mt-1 truncate text-xs text-[#99aaa1]">
                  {selectedDocument.absolutePath}
                </p>
              </div>
              <textarea
                name="content"
                defaultValue={selectedDocument.content}
                className="min-h-[560px] w-full resize-y border-0 bg-black/25 p-4 font-mono text-sm leading-6 text-[#d9f6e8] outline-none"
              />
              <div className="border-t border-white/10 px-4 py-3">
                <button type="submit" className="ao-button-primary">
                  保存文档
                </button>
              </div>
            </form>

            <div className="ao-panel ao-enter ao-v2-brain-preview">
              <div className="border-b border-white/10 px-4 py-3">
                <h2 className="font-bold text-white">预览</h2>
                <p className="mt-1 text-xs text-[#99aaa1]">根据 Markdown 内容渲染</p>
              </div>
              <div className="min-h-[620px] p-5">
                <MarkdownPreview content={selectedDocument.content} />
              </div>
            </div>
          </section>
        </div>
      </main>
    </>
  );
}
