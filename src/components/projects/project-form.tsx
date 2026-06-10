import type { Project } from "@prisma/client";

type ProjectFormProps = {
  action: (formData: FormData) => void | Promise<void>;
  project?: Project;
  submitLabel: string;
};

export function ProjectForm({ action, project, submitLabel }: ProjectFormProps) {
  return (
    <form action={action} className="space-y-6">
      <label className="block">
        <span className="text-sm font-bold text-[#353832]">名称</span>
        <input
          required
          name="name"
          defaultValue={project?.name}
          className="ao-input mt-2"
          placeholder="例如：AI Frontier Navigation"
        />
      </label>

      <label className="block">
        <span className="text-sm font-bold text-[#353832]">产品描述</span>
        <textarea
          name="description"
          defaultValue={project?.description ?? ""}
          rows={5}
          className="ao-input mt-2"
          placeholder="这个项目要解决什么问题？目标用户是谁？第一版要做到什么程度？"
        />
      </label>

      <div className="grid gap-5 md:grid-cols-2">
        <label className="block">
          <span className="text-sm font-bold text-[#353832]">本地仓库路径</span>
          <input
            name="repoPath"
            defaultValue={project?.repoPath ?? ""}
            className="ao-input mt-2"
            placeholder="C:\\Projects\\app"
          />
        </label>

        <label className="block">
          <span className="text-sm font-bold text-[#353832]">GitHub URL</span>
          <input
            name="githubRepoUrl"
            defaultValue={project?.githubRepoUrl ?? ""}
            className="ao-input mt-2"
            placeholder="https://github.com/org/repo"
          />
        </label>
      </div>

      {!project ? (
        <section className="ao-shell p-5">
          <div className="flex flex-col justify-between gap-3 md:flex-row md:items-start">
            <div>
              <h2 className="text-base font-bold text-[#171715]">
                新项目自动初始化
              </h2>
              <p className="ao-copy mt-1 max-w-2xl text-xs">
                适合从 0 到 1 创建产品：本地文件夹、公开 GitHub 仓库、Git 初始化和 main 分支会自动准备好。
              </p>
            </div>
            <span className="ao-chip border-[#157a72]/28 bg-[#157a72]/10 text-[#0d5d57]">
              默认开启
            </span>
          </div>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <label className="block">
              <span className="text-sm font-bold text-[#353832]">默认父目录</span>
              <input name="parentFolder" defaultValue="F:\\" className="ao-input mt-2" />
            </label>
            <div className="grid gap-3 md:pt-8">
              <label className="flex min-h-11 items-center gap-3 rounded-xl border border-black/10 bg-white/58 px-3 text-sm font-semibold text-[#353832]">
                <input
                  name="createLocalWorkspace"
                  type="checkbox"
                  defaultChecked
                  className="h-4 w-4 rounded border-black/20 accent-[#157a72]"
                />
                <span>创建本地项目文件夹</span>
              </label>
              <label className="flex min-h-11 items-center gap-3 rounded-xl border border-black/10 bg-white/58 px-3 text-sm font-semibold text-[#353832]">
                <input
                  name="createGithubRepository"
                  type="checkbox"
                  defaultChecked
                  className="h-4 w-4 rounded border-black/20 accent-[#157a72]"
                />
                <span>创建公开 GitHub 仓库</span>
              </label>
            </div>
          </div>
        </section>
      ) : null}

      {project ? (
        <label className="block max-w-xs">
          <span className="text-sm font-bold text-[#353832]">状态</span>
          <select name="status" defaultValue={project.status} className="ao-input mt-2">
            <option value="ACTIVE">启用</option>
            <option value="ARCHIVED">归档</option>
          </select>
        </label>
      ) : null}

      <button type="submit" className="ao-button-primary">
        {submitLabel}
      </button>
    </form>
  );
}
