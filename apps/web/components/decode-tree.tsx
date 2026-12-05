"use client";

import type { DecodeNode } from "@interchain/core";
import { ChevronRightIcon, CopyIcon, TriangleAlertIcon } from "lucide-react";
import { memo, useCallback, useRef, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { shortType } from "@/lib/format";
import { JsonView } from "@/components/json-view";

/** Nodes deeper than this, or lists longer than BIG_LIST, start collapsed. */
const OPEN_DEPTH = 4;
const BIG_LIST = 25;

/**
 * Collapsible decode tree: `field  Type  value`. Keyboard: Up/Down move,
 * Right opens (or steps in), Left closes (or steps out), Home/End jump.
 */
export function DecodeTree({ root, label }: { root: DecodeNode; label: string }) {
  const ref = useRef<HTMLUListElement>(null);

  const onKeyDown = useCallback((e: KeyboardEvent<HTMLUListElement>) => {
    const tree = ref.current;
    const current = document.activeElement as HTMLElement | null;
    if (!tree || !current || current.getAttribute("role") !== "treeitem") return;
    const items = Array.from(tree.querySelectorAll<HTMLElement>('[role="treeitem"]'));
    const i = items.indexOf(current);
    const focus = (el: HTMLElement | undefined) => {
      if (!el) return;
      e.preventDefault();
      current.tabIndex = -1;
      el.tabIndex = 0;
      el.focus();
    };
    const expanded = current.getAttribute("aria-expanded");
    switch (e.key) {
      case "ArrowDown":
        focus(items[i + 1]);
        break;
      case "ArrowUp":
        focus(items[i - 1]);
        break;
      case "Home":
        focus(items[0]);
        break;
      case "End":
        focus(items[items.length - 1]);
        break;
      case "ArrowRight":
        if (expanded === "false") {
          e.preventDefault();
          current.click();
        } else if (expanded === "true") focus(items[i + 1]);
        break;
      case "ArrowLeft":
        if (expanded === "true") {
          e.preventDefault();
          current.click();
        } else {
          const parent = current.closest('[role="group"]')?.previousElementSibling as HTMLElement | null;
          if (parent?.getAttribute("role") === "treeitem") focus(parent);
        }
        break;
    }
  }, []);

  const children = root.children ?? [];
  return (
    <ul
      ref={ref}
      role="tree"
      aria-label={label}
      onKeyDown={onKeyDown}
      className="font-mono text-[13px] leading-[1.4]"
    >
      {children.length ? (
        children.map((n, i) => <TreeRow key={`${n.name}-${i}`} node={n} depth={0} first={i === 0} />)
      ) : (
        <TreeRow node={root} depth={0} first />
      )}
    </ul>
  );
}

const TreeRow = memo(function TreeRow({ node, depth, first }: { node: DecodeNode; depth: number; first: boolean }) {
  const kids = node.children ?? [];
  const hasKids = kids.length > 0;
  const [open, setOpen] = useState(depth < OPEN_DEPTH && kids.length <= BIG_LIST);
  const anyType = node.typeName === "google.protobuf.Any" ? kids.find((k) => k.name === "@type")?.value : undefined;
  const shownKids = anyType ? kids.filter((k) => k.name !== "@type") : kids;
  const isList = node.typeName?.startsWith("repeated ") || node.typeName?.startsWith("map<");
  const jsonPayload = node.hint?.startsWith("JSON payload") ? parseJson(node.value) : undefined;

  return (
    <li role="none">
      <div
        role="treeitem"
        aria-expanded={hasKids ? open : undefined}
        aria-selected={false}
        aria-level={depth + 1}
        tabIndex={first && depth === 0 ? 0 : -1}
        onClick={() => hasKids && setOpen((o) => !o)}
        className={cn(
          "group flex min-h-7 cursor-default items-start gap-2 rounded-sm py-0.5 pr-2 outline-none",
          "hover:bg-muted/60 focus-visible:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
          hasKids && "cursor-pointer",
        )}
        style={{ paddingLeft: `${depth * 16 + 4}px` }}
      >
        <span className="mt-[3px] flex size-4 shrink-0 items-center justify-center text-muted-foreground">
          {hasKids ? (
            <ChevronRightIcon className={cn("size-3.5 transition-transform duration-100", open && "rotate-90")} />
          ) : null}
        </span>
        <span className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className={cn("shrink-0", node.unknown ? "text-warning" : "text-syntax-key")}>
            {node.unknown ? <TriangleAlertIcon aria-label="Unknown field" className="mr-1 inline size-3 align-[-1px]" /> : null}
            {node.name}
          </span>
          {anyType !== undefined ? (
            <span className="text-primary" title={String(anyType)}>
              {shortType(String(anyType))}
            </span>
          ) : node.typeName ? (
            <span className="shrink-0 text-muted-foreground/80" title={node.typeName}>
              {isList ? `${shortType(node.typeName)}[${kids.length}]` : shortType(node.typeName)}
            </span>
          ) : null}
          {node.value !== undefined && !jsonPayload ? <Value value={node.value} typeName={node.typeName} /> : null}
          {node.hint ? (
            <span className="rounded bg-muted px-1.5 py-px font-sans text-[11px] text-muted-foreground">{node.hint}</span>
          ) : null}
          {node.unknown ? <span className="font-sans text-[11px] text-warning">not in schema</span> : null}
        </span>
      </div>
      {jsonPayload !== undefined ? (
        <div className="py-1 pr-2" style={{ paddingLeft: `${depth * 16 + 28}px` }}>
          <div className="rounded-md border bg-code px-3 py-2">
            <JsonView value={jsonPayload} />
          </div>
        </div>
      ) : null}
      {hasKids && open ? (
        <ul role="group">
          {shownKids.map((k, i) => (
            <TreeRow key={`${k.name}-${i}`} node={k} depth={depth + 1} first={false} />
          ))}
        </ul>
      ) : null}
    </li>
  );
});

function parseJson(v: DecodeNode["value"]): unknown {
  if (typeof v !== "string") return undefined;
  try {
    return JSON.parse(v) as unknown;
  } catch {
    return undefined;
  }
}

function Value({ value, typeName }: { value: string | number | boolean | null; typeName: string | undefined }) {
  const text = value === null ? "null" : String(value);
  const isString = typeof value === "string" && typeName !== "enum" && !/int|fixed|double|float/.test(typeName ?? "");
  return (
    <span className="inline-flex min-w-0 max-w-full items-baseline gap-1">
      <span
        className={cn(
          "min-w-0 break-all",
          isString ? "text-syntax-string" : typeof value === "boolean" || value === null ? "text-syntax-literal" : "text-syntax-number",
          text.length > 400 && "line-clamp-6",
        )}
      >
        {text}
      </span>
      <button
        type="button"
        tabIndex={-1}
        aria-label="Copy value"
        onClick={(e) => {
          e.stopPropagation();
          void navigator.clipboard.writeText(text).then(() => toast.success("Copied value"));
        }}
        className="shrink-0 self-center rounded p-0.5 text-muted-foreground opacity-0 hover:text-foreground group-hover:opacity-100 group-focus-visible:opacity-100"
      >
        <CopyIcon className="size-3" />
      </button>
    </span>
  );
}
