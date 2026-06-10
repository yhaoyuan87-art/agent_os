import ReactMarkdown from "react-markdown";

type MarkdownPreviewProps = {
  content: string;
};

export function MarkdownPreview({ content }: MarkdownPreviewProps) {
  return (
    <div className="space-y-4 text-sm leading-7 text-[#c6d6ce]">
      <ReactMarkdown
        components={{
          h1: ({ children }) => (
            <h1 className="text-2xl font-bold text-white">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="border-b border-white/10 pb-2 text-lg font-bold text-white">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-bold text-[#9dffd0]">{children}</h3>
          ),
          p: ({ children }) => <p className="break-words">{children}</p>,
          ul: ({ children }) => (
            <ul className="list-disc space-y-1 pl-5">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal space-y-1 pl-5">{children}</ol>
          ),
          code: ({ children }) => (
            <code className="rounded border border-white/10 bg-black/40 px-1.5 py-0.5 font-mono text-xs text-[#9dffd0]">
              {children}
            </code>
          ),
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded-md border border-white/10 bg-black/60 p-4 text-xs text-[#d9f6e8]">
              {children}
            </pre>
          ),
        }}
      >
        {content || "_空文档。_"}
      </ReactMarkdown>
    </div>
  );
}
