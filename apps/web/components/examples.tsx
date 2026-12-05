"use client";

import { ArrowRightIcon } from "lucide-react";
import { chainLabel } from "@/lib/chains";
import { EXAMPLES, type Example } from "@/lib/examples";

export function Examples({ onPick }: { onPick: (ex: Example) => void }) {
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Nothing to paste yet? Try a real one:</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {EXAMPLES.map((ex) => (
          <li key={ex.id}>
            <button
              type="button"
              onClick={() => onPick(ex)}
              className="group flex w-full items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-left transition-colors duration-100 hover:border-primary/50 hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="min-w-0">
                <span className="block text-sm font-medium">{ex.label}</span>
                <span className="block truncate font-mono text-xs text-muted-foreground">
                  {chainLabel(ex.chain)} · {ex.detail}
                </span>
              </span>
              <ArrowRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform duration-100 group-hover:translate-x-0.5 group-hover:text-primary" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
