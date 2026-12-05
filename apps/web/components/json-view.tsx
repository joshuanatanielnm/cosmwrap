import type { ReactNode } from "react";

/** Pretty-printed JSON with token colours. Plain text stays selectable and copyable. */
export function JsonView({ value }: { value: unknown }) {
  return (
    <pre className="overflow-x-auto font-mono text-[13px] leading-[1.45] whitespace-pre-wrap break-all">
      <code>{render(value, 0)}</code>
    </pre>
  );
}

function render(v: unknown, depth: number): ReactNode {
  const pad = "  ".repeat(depth + 1);
  const end = "  ".repeat(depth);
  if (v === null) return <span className="text-syntax-literal">null</span>;
  if (typeof v === "boolean") return <span className="text-syntax-literal">{String(v)}</span>;
  if (typeof v === "number") return <span className="text-syntax-number">{v}</span>;
  if (typeof v === "string") return <span className="text-syntax-string">{JSON.stringify(v)}</span>;
  if (Array.isArray(v)) {
    if (v.length === 0) return "[]";
    return (
      <>
        {"[\n"}
        {v.map((x, i) => (
          <span key={i}>
            {pad}
            {render(x, depth + 1)}
            {i < v.length - 1 ? ",\n" : "\n"}
          </span>
        ))}
        {end}
        {"]"}
      </>
    );
  }
  if (typeof v === "object") {
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length === 0) return "{}";
    return (
      <>
        {"{\n"}
        {entries.map(([k, x], i) => (
          <span key={k}>
            {pad}
            <span className="text-syntax-key">{JSON.stringify(k)}</span>
            {": "}
            {render(x, depth + 1)}
            {i < entries.length - 1 ? ",\n" : "\n"}
          </span>
        ))}
        {end}
        {"}"}
      </>
    );
  }
  return String(v);
}
