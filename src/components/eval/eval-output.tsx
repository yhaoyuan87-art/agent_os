type EvalOutputProps = {
  output?: string | null;
};

export function EvalOutput({ output }: EvalOutputProps) {
  return (
    <pre className="max-h-80 overflow-auto rounded-md bg-slate-950 p-4 text-xs leading-5 text-slate-100">
      {output || "No output."}
    </pre>
  );
}
