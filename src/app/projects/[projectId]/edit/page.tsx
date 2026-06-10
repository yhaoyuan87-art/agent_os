import Link from "next/link";
import { notFound } from "next/navigation";
import { updateProjectAction } from "@/app/projects/actions";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectForm } from "@/components/projects/project-form";
import { getProject } from "@/lib/projects/project-query-service";

type EditProjectPageProps = {
  params: Promise<{ projectId: string }>;
};

export default async function EditProjectPage({ params }: EditProjectPageProps) {
  const { projectId } = await params;
  const project = await getProject(projectId);

  if (!project) {
    notFound();
  }

  const updateAction = updateProjectAction.bind(null, project.id);

  return (
    <>
      <AppHeader />
      <main className="ao-page max-w-4xl flex-1">
        <Link href={`/projects/${project.id}`} className="ao-back-link">
          返回项目
        </Link>
        <div className="ao-panel-strong ao-enter mt-6 p-6">
          <p className="ao-label">项目设置</p>
          <h1 className="ao-title mt-3 text-3xl">编辑项目</h1>
          <p className="ao-copy mt-2 text-sm">更新 AgentOS 使用的项目元数据。</p>
          <div className="mt-8">
            <ProjectForm
              action={updateAction}
              project={project}
              submitLabel="保存修改"
            />
          </div>
        </div>
      </main>
    </>
  );
}
