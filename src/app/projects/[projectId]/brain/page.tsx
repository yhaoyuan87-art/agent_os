import Link from "next/link";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/layout/app-header";
import { MarkdownPreview } from "@/components/brain/markdown-preview";
import {
  createAdrDocumentAction,
  updateBrainDocumentAction,
} from "@/app/projects/[projectId]/brain/actions";
import {
  getBrainWorkspace,
  initializeBrain,
} from "@/lib/brain/brain-service";
import { getProject } from "@/lib/projects/project-service";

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
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <Link
              href={`/projects/${project.id}`}
              className="text-sm text-slate-600 hover:text-slate-950"
            >
              Back to project
            </Link>
            <h1 className="mt-4 text-3xl font-semibold text-slate-950">
              Brain
            </h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-600">
              PRD, Architecture, Roadmap, Backlog, and ADR live as Markdown
              files. The database only stores document indexes.
            </p>
          </div>
          <div className="rounded-md border border-slate-200 bg-white px-4 py-3 text-right text-xs text-slate-500">
            <p className="font-medium text-slate-700">Brain root</p>
            <p className="mt-1 max-w-sm break-all">{brainWorkspace}</p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <aside className="space-y-4">
            <div className="rounded-md border border-slate-200 bg-white p-3">
              <p className="px-2 py-1 text-xs font-semibold uppercase text-slate-500">
                Documents
              </p>
              <nav className="mt-2 space-y-1">
                {documents.map((document) => (
                  <Link
                    key={document.id}
                    href={`/projects/${project.id}/brain?doc=${document.id}`}
                    className={`block rounded-md px-3 py-2 text-sm ${
                      document.id === selectedDocument.id
                        ? "bg-slate-950 font-medium text-white"
                        : "text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span className="block">{document.title}</span>
                    <span className="mt-0.5 block truncate text-xs opacity-70">
                      v{document.version} - {document.path}
                    </span>
                  </Link>
                ))}
              </nav>
            </div>

            <form
              action={createAdrAction}
              className="rounded-md border border-slate-200 bg-white p-4"
            >
              <h2 className="text-sm font-semibold text-slate-950">New ADR</h2>
              <input
                required
                name="title"
                className="mt-3 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-950 outline-none focus:border-slate-900"
                placeholder="Decision title"
              />
              <button
                type="submit"
                className="mt-3 w-full rounded-md bg-slate-950 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
              >
                Create ADR
              </button>
            </form>
          </aside>

          <section className="grid gap-6 xl:grid-cols-2">
            <form
              key={selectedDocument.id}
              action={saveAction}
              className="rounded-md border border-slate-200 bg-white"
            >
              <div className="border-b border-slate-200 px-4 py-3">
                <h2 className="font-semibold text-slate-950">
                  Edit {selectedDocument.title}
                </h2>
                <p className="mt-1 truncate text-xs text-slate-500">
                  {selectedDocument.absolutePath}
                </p>
              </div>
              <textarea
                name="content"
                defaultValue={selectedDocument.content}
                className="min-h-[560px] w-full resize-y border-0 p-4 font-mono text-sm leading-6 text-slate-950 outline-none"
              />
              <div className="border-t border-slate-200 px-4 py-3">
                <button
                  type="submit"
                  className="rounded-md bg-slate-950 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Save Document
                </button>
              </div>
            </form>

            <div className="rounded-md border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-4 py-3">
                <h2 className="font-semibold text-slate-950">Preview</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Rendered from the Markdown file content
                </p>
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
