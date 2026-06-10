import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { createProjectAction } from "@/app/projects/actions";
import { AppHeader } from "@/components/layout/app-header";
import { ProjectForm } from "@/components/projects/project-form";

export default function NewProjectPage() {
  return (
    <>
      <AppHeader />
      <main className="ao-page flex-1">
        <Link href="/projects" className="text-sm font-bold text-[#6d7169] hover:text-[#171715]">
          返回项目列表
        </Link>

        <section className="mt-5 grid gap-5 lg:grid-cols-[420px_minmax(0,1fr)]">
          <aside className="ao-panel-strong ao-enter relative overflow-hidden p-6">
            <div className="relative z-10">
              <p className="ao-label">新产品流程</p>
              <h1 className="ao-title mt-4 text-4xl leading-tight">
                创建一个真实可执行的项目
              </h1>
              <p className="ao-copy mt-4 text-sm">
                这里的描述会直接进入 PM 第一轮需求。AgentOS 会创建本地文件夹、公开 GitHub 仓库、初始化 Git，然后进入 Brain 和任务批次流程。
              </p>
              <div className="mt-7 grid gap-3">
                {["本地工作区", "公开 GitHub 仓库", "PM 追问", "Brain 四件套", "首批任务"].map(
                  (item, index) => (
                    <div
                      key={item}
                      className="ao-enter flex items-center gap-3 rounded-xl border border-black/10 bg-white/58 px-4 py-3 text-sm font-semibold text-[#353832]"
                      style={{ "--i": index } as CSSProperties}
                    >
                      <span className="h-2 w-2 rounded-full bg-[#157a72]" />
                      {item}
                    </div>
                  ),
                )}
              </div>
            </div>
            <Image
              src="/agentos-art/hero-material.png"
              alt="新项目创建封面材质"
              width={640}
              height={640}
              className="absolute -bottom-24 -right-24 hidden w-72 rotate-6 rounded-[28px] opacity-28 sm:block"
            />
          </aside>

          <section className="ao-shell ao-enter p-6" style={{ "--i": 2 } as CSSProperties}>
            <div className="mb-7">
              <p className="ao-label">项目设置</p>
              <h2 className="ao-title mt-3 text-2xl">项目信息</h2>
              <p className="ao-copy mt-2 text-sm">
                不填写已有仓库路径时，系统会按项目 slug 在默认父目录下创建新文件夹。创建完成后会进入产品启动向导。
              </p>
            </div>
            <ProjectForm action={createProjectAction} submitLabel="创建项目" />
          </section>
        </section>
      </main>
    </>
  );
}
