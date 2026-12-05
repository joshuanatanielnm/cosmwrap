"use client";

import type { DecodeNode, Detection } from "@interchain/core";
import {
  CheckCircle2Icon,
  ChevronDownIcon,
  CircleAlertIcon,
  CopyIcon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DecodeTree } from "@/components/decode-tree";
import { JsonView } from "@/components/json-view";
import { ShareButton, type ShareLink } from "@/components/share-button";
import { wireTreeToNodes } from "@interchain/core";
import { chainLabel } from "@/lib/chains";
import type { DecodeOutcome } from "@/lib/decode";
import { formatCoins, shortHash, shortType, typePackage } from "@/lib/format";
import { cn } from "@/lib/utils";

type Ok = Extract<DecodeOutcome, { status: "ok" }>;
type Err = Extract<DecodeOutcome, { status: "error" }>;

export function ErrorPanel({ outcome }: { outcome: Err }) {
  return (
    <div role="alert" className="flex gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
      <OctagonXIcon className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
      <div className="space-y-1 text-sm">
        <p className="font-medium">{outcome.message}</p>
        {outcome.hint ? <p className="text-muted-foreground">{outcome.hint}</p> : null}
      </div>
    </div>
  );
}

export function ResultPanel({
  outcome,
  getShareLink,
  onShare,
  onCopyJson,
  onPickType,
}: {
  outcome: Ok;
  getShareLink: () => ShareLink | undefined;
  onShare: (l: ShareLink) => void;
  onCopyJson: () => void;
  onPickType: (typeName: string) => void;
}) {
  const d = outcome.decoded;
  const typeName = d.kind === "wire" ? "Raw protobuf" : d.result.typeName;
  const issues = d.kind === "wire" ? [] : d.result.issues;
  const unknown = d.kind === "wire" ? 0 : d.result.unknownFieldCount;
  const clean = d.kind !== "wire" && unknown === 0;
  const failedTx = outcome.tx && outcome.tx.code !== 0;

  return (
    <section aria-label="Decoded result" className="overflow-hidden rounded-lg border bg-card">
      <header className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {clean ? (
              <CheckCircle2Icon className="size-4 text-success" aria-label="Decoded cleanly" />
            ) : (
              <TriangleAlertIcon className="size-4 text-warning" aria-label="Decoded with warnings" />
            )}
            <h2 className="font-mono text-base font-semibold break-all" title={typeName}>
              {d.kind === "tx" ? "Transaction" : d.kind === "wire" ? typeName : shortType(typeName)}
            </h2>
            {d.detection ? <Confidence detection={d.detection} current={typeName} onPick={onPickType} /> : null}
          </div>
          <p className="font-mono text-xs break-all text-muted-foreground">
            {d.kind === "message" ? typePackage(typeName) : d.kind === "tx" ? d.result.messageTypes.map(shortType).join(" · ") : "Schema did not match; showing wire fields"}
          </p>
          <p className="text-xs text-muted-foreground">
            {chainLabel(outcome.chain)} schema {outcome.schema.appVersion || "live"} ({outcome.schema.source}
            {outcome.schema.exactVersion ? "" : ", version mismatch"}) · {outcome.bytes.length.toLocaleString()} bytes ·{" "}
            {outcome.ms} ms
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" onClick={onCopyJson} disabled={d.kind === "wire"}>
            <CopyIcon /> Copy JSON
          </Button>
          <ShareButton getLink={getShareLink} onShare={onShare} />
        </div>
      </header>

      {d.kind === "tx" ? (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-b px-4 py-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
          <Meta label="Hash" mono value={shortHash(outcome.tx?.hash ?? d.result.hash, 8)} title={outcome.tx?.hash ?? d.result.hash} />
          <Meta
            label="Status"
            value={
              outcome.tx ? (
                failedTx ? (
                  <span className="text-destructive">
                    Failed ({outcome.tx.codespace} {outcome.tx.code})
                  </span>
                ) : (
                  <span className="text-success">Success</span>
                )
              ) : (
                <span className="text-muted-foreground">Not looked up</span>
              )
            }
          />
          <Meta label="Fee" mono value={formatCoins((d.result.json as { auth_info?: { fee?: { amount?: unknown } } }).auth_info?.fee?.amount)} />
          {outcome.tx ? <Meta label="Height" mono value={Number(outcome.tx.height).toLocaleString("en-US")} /> : null}
          <Meta
            label={outcome.tx ? "Gas used / wanted" : "Gas limit"}
            mono
            value={
              outcome.tx
                ? `${Number(outcome.tx.gasUsed).toLocaleString("en-US")} / ${Number(outcome.tx.gasWanted).toLocaleString("en-US")}`
                : Number((d.result.json as { auth_info?: { fee?: { gas_limit?: string } } }).auth_info?.fee?.gas_limit ?? 0).toLocaleString("en-US")
            }
          />
          {failedTx && outcome.tx?.log ? (
            <div className="col-span-full">
              <dt className="text-xs text-muted-foreground">Log</dt>
              <dd className="font-mono text-xs break-all text-destructive">{outcome.tx.log}</dd>
            </div>
          ) : null}
        </dl>
      ) : null}

      {issues.length || d.kind === "wire" ? (
        <div className="space-y-1 border-b bg-warning/5 px-4 py-3 text-sm">
          <p className="flex items-center gap-2 font-medium text-warning">
            <CircleAlertIcon className="size-4" aria-hidden />
            {d.kind === "wire"
              ? "No schema type fits these bytes with confidence."
              : `${unknown} field${unknown === 1 ? "" : "s"} not in the schema`}
          </p>
          {d.kind === "wire" ? (
            <p className="text-muted-foreground">
              Showing raw field numbers. Pin a type above, or switch chain if the bytes come from another network.
            </p>
          ) : (
            <ul className="space-y-0.5 font-mono text-xs text-muted-foreground">
              {issues.slice(0, 6).map((i, n) => (
                <li key={n} className="break-all">
                  {i.path}: {i.detail}
                </li>
              ))}
              {issues.length > 6 ? <li>…and {issues.length - 6} more</li> : null}
            </ul>
          )}
        </div>
      ) : null}

      <Tabs defaultValue="tree" className="gap-0">
        <div className="flex items-center justify-between border-b px-2">
          <TabsList variant="line" className="h-10">
            <TabsTrigger value="tree">Tree</TabsTrigger>
            <TabsTrigger value="json" disabled={d.kind === "wire"}>
              JSON
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="tree" className="max-h-[70vh] overflow-auto p-2 sm:p-3">
          {d.kind === "wire" ? (
            <DecodeTree root={{ name: "wire", children: plain(wireTreeToNodes(d.fields)) }} label="Wire fields" />
          ) : (
            <DecodeTree root={d.result.tree} label="Decoded fields" />
          )}
        </TabsContent>
        <TabsContent value="json" className="max-h-[70vh] overflow-auto bg-code p-3 sm:p-4">
          {d.kind !== "wire" ? <JsonView value={d.result.json} /> : null}
        </TabsContent>
      </Tabs>
    </section>
  );
}

/** In the raw wire view every field is "unknown"; drop the flag so it is not flagged on every row. */
function plain(nodes: DecodeNode[]): DecodeNode[] {
  return nodes.map((node) => {
    const n: DecodeNode = { ...node };
    delete n.unknown;
    if (node.children) n.children = plain(node.children);
    return n;
  });
}

function Meta({ label, value, mono, title }: { label: string; value: React.ReactNode; mono?: boolean; title?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("truncate", mono && "font-mono text-[13px]")} title={title}>
        {value}
      </dd>
    </div>
  );
}

function Confidence({
  detection,
  current,
  onPick,
}: {
  detection: Detection;
  current: string;
  onPick: (typeName: string) => void;
}) {
  const tone =
    detection.label === "high"
      ? "border-success/40 text-success"
      : detection.label === "medium"
        ? "border-warning/40 text-warning"
        : "border-warning/50 text-warning";
  const others = [detection.winner, ...detection.runnersUp].filter((c) => c && c.typeName !== current);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring",
            tone,
          )}
        >
          {detection.label} confidence
          <span className="font-mono opacity-80">{Math.round(detection.confidence * 100)}%</span>
          <ChevronDownIcon className="size-3" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          Detected by how cleanly the bytes fit each schema type. Pick another reading:
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {others.length === 0 ? (
          <DropdownMenuItem disabled>No other candidates</DropdownMenuItem>
        ) : (
          others.map((c) =>
            c ? (
              <DropdownMenuItem key={c.typeName} onSelect={() => onPick(c.typeName)} className="flex-col items-start gap-0">
                <span className="font-mono text-xs">{shortType(c.typeName)}</span>
                <span className="font-mono text-[11px] text-muted-foreground">
                  {typePackage(c.typeName)} · fit {Math.round(c.score * 100)}%
                </span>
              </DropdownMenuItem>
            ) : null,
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
