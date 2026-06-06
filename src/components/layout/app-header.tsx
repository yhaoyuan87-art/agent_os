import Link from "next/link";

export function AppHeader() {
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
        <Link href="/projects" className="text-lg font-semibold text-slate-950">
          Agent OS
        </Link>
        <nav className="flex items-center gap-4 text-sm text-slate-600">
          <Link href="/projects" className="hover:text-slate-950">
            Projects
          </Link>
          <span className="text-slate-300">Phase 1</span>
        </nav>
      </div>
    </header>
  );
}
