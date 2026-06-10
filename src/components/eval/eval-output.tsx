type EvalOutputProps = {
  output?: string | null;
};

export function EvalOutput({ output }: EvalOutputProps) {
  return (
    <pre className="max-h-80 max-w-full overflow-auto whitespace-pre-wrap break-words rounded-md border border-white/10 bg-black/60 p-4 text-xs leading-5 text-[#d9f6e8]">
      {output || "无输出。"}
    </pre>
  );
}
