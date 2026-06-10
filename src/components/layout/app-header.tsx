import Link from "next/link";

export function AppHeader() {
  return (
    <header className="ao-topbar sticky top-0 z-30">
      <div className="ao-topbar-inner mx-auto flex h-16 max-w-[1480px] items-center justify-between px-6 max-sm:px-4">
        <Link href="/projects" className="ao-brand flex items-center gap-3">
          <span className="ao-brand-mark grid h-9 w-9 place-items-center rounded-xl text-sm font-black text-white shadow-sm">
            AO
          </span>
          <span>
            <span className="block text-sm font-bold tracking-tight text-[#171715]">
              AgentOS
            </span>
            <span className="block text-xs font-medium text-[#6d7169]">
              产品意图到 PR 的本地执行台
            </span>
          </span>
        </Link>

        <nav className="hidden items-center gap-2 text-sm sm:flex">
          <Link href="/projects" className="ao-button-secondary h-10 min-h-10 px-3">
            项目
          </Link>
          <span className="ao-topbar-chip hidden rounded-full px-3 py-2 text-xs font-bold sm:inline-flex">
            本地执行中枢
          </span>
        </nav>
      </div>
    </header>
  );
}
