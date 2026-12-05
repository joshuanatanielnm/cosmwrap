"use client";

import { chainLabel } from "@/lib/chains";
import { EXAMPLES, type Example } from "@/lib/examples";

function preview(text: string): string {
  return text.length > 22 ? `${text.slice(0, 10)}…${text.slice(-8)}` : text;
}

export function Examples({ onPick }: { onPick: (ex: Example) => void }) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm text-muted-foreground">Nothing to paste yet? Decode a real one from mainnet.</h2>
      <ul className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {EXAMPLES.map((ex) => (
          <li key={ex.id}>
            <button
              type="button"
              onClick={() => onPick(ex)}
              className="group flex h-full w-full flex-col gap-3 rounded-lg border bg-card px-3 py-3 sm:px-4 text-left transition-colors duration-100 hover:border-primary/60 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="min-w-0 space-y-0.5">
                <span className="block text-xs text-muted-foreground">
                  {chainLabel(ex.chain)} {ex.detail}
                </span>
                <span className="block text-sm font-medium">{ex.label}</span>
              </span>
              <span className="mt-auto block truncate font-mono text-[11px] text-muted-foreground/80 group-hover:text-primary">
                {preview(ex.text)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
