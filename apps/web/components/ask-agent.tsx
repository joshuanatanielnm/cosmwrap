"use client";

import { CopyIcon } from "lucide-react";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MCP_PACKAGE } from "@/lib/site";

const SNIPPETS = [
  { id: "claude", label: "Claude Code", code: `claude mcp add interchain -- npx -y ${MCP_PACKAGE}` },
  {
    id: "json",
    label: "Cursor / Claude Desktop",
    code: JSON.stringify({ mcpServers: { interchain: { command: "npx", args: ["-y", MCP_PACKAGE] } } }, null, 2),
  },
];

const PROMPTS = [
  "Decode this tx and tell me why it failed",
  "What did this Osmosis pool query return?",
  "List the message types in the last block on Neutron",
];

export function AskAgent() {
  return (
    <section id="agent" aria-labelledby="agent-title" className="scroll-mt-20 rounded-lg border bg-card">
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1fr_1.2fr]">
        <div className="space-y-3">
          <p className="font-mono text-xs text-primary">MCP server</p>
          <h2 id="agent-title" className="text-xl font-semibold tracking-tight">
            Ask your agent instead
          </h2>
          <p className="text-sm text-muted-foreground">
            The same engine runs as a read-only MCP server. Your coding agent can decode bytes, look up txs, query chain
            state and list a chain&apos;s message types. Results link back here so you can check them.
          </p>
          <ul className="space-y-1.5 text-sm">
            {PROMPTS.map((p) => (
              <li key={p} className="font-mono text-xs text-muted-foreground before:mr-2 before:text-primary before:content-['>']">
                {p}
              </li>
            ))}
          </ul>
        </div>
        <Tabs defaultValue="claude" className="min-w-0">
          <TabsList>
            {SNIPPETS.map((s) => (
              <TabsTrigger key={s.id} value={s.id}>
                {s.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {SNIPPETS.map((s) => (
            <TabsContent key={s.id} value={s.id} className="relative">
              <pre className="overflow-x-auto rounded-md border bg-code p-3 pr-10 font-mono text-[13px] leading-relaxed">
                <code>{s.code}</code>
              </pre>
              <button
                type="button"
                aria-label={`Copy ${s.label} setup`}
                onClick={() => void navigator.clipboard.writeText(s.code).then(() => toast.success("Copied"))}
                className="absolute top-2 right-2 rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <CopyIcon className="size-3.5" />
              </button>
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </section>
  );
}
