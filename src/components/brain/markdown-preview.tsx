import ReactMarkdown from "react-markdown";

type MarkdownPreviewProps = {
  content: string;
};

export function MarkdownPreview({ content }: MarkdownPreviewProps) {
  return (
    <div className="space-y-4 text-sm leading-6 text-slate-700">
      <ReactMarkdown
        components={{
          h1: ({ children }) => (
            <h1 className="text-2xl font-semibold text-slate-950">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="border-b border-slate-200 pb-1 text-lg font-semibold text-slate-950">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-semibold text-slate-950">{children}</h3>
          ),
          ul: ({ children }) => (
            <ul className="list-disc space-y-1 pl-5">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1 pl-5">{children}</ol>
          ),
          code: ({ children }) => (
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-xs text-slate-950">
              {children}
            </code>
          ),
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded-md bg-slate-950 p-4 text-xs text-white">
              {children}
            </pre>
          ),
        }}
      >
        {content || "_Empty document._"}
      </ReactMarkdown>
    </div>
  );
}
