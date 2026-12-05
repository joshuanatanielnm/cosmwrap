"use client";

import { payloadLink, sniffInput, txLink, TX_RAW } from "@interchain/core";
import { LoaderCircleIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ChainPicker } from "@/components/chain-picker";
import { Examples } from "@/components/examples";
import { PinPicker, type Pin } from "@/components/pin-picker";
import { ErrorPanel, ResultPanel } from "@/components/result-panel";
import type { ShareLink } from "@/components/share-button";
import { useDecode } from "@/hooks/use-decode";
import { trackEvent } from "@/lib/analytics";
import { chainLabel, DEFAULT_CHAIN } from "@/lib/chains";
import { unknownBucket } from "@/lib/decode";
import type { Example } from "@/lib/examples";
import { cn } from "@/lib/utils";

export interface DecoderInitial {
  chain?: string;
  text?: string;
  typeName?: string;
  queryPath?: string;
  /** Set when the page was opened from a share link. */
  link?: "tx" | "payload" | "fragment";
}

const FORMAT_LABEL: Record<string, string> = {
  txhash: "tx hash",
  hex: "hex",
  base64: "base64",
  json: "JSON",
  invalid: "unrecognised",
};

export function Decoder({ initial = {} }: { initial?: DecoderInitial }) {
  const [chain, setChain] = useState(initial.chain ?? DEFAULT_CHAIN);
  const [text, setText] = useState(initial.text ?? "");
  const [pin, setPin] = useState<Pin>(
    initial.queryPath
      ? { kind: "query", value: initial.queryPath }
      : initial.typeName
        ? { kind: "type", value: initial.typeName }
        : undefined,
  );
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const linkTracked = useRef(false);

  const params = {
    chain,
    text,
    typeName: pin?.kind === "type" ? pin.value : undefined,
    queryPath: pin?.kind === "query" ? pin.value : undefined,
  };
  const { outcome, loading } = useDecode(params);
  const sniffed = useMemo(() => sniffInput(text), [text]);

  // Paste anywhere on the page lands in the box.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, [contenteditable]") ?? null)) return;
      const pasted = e.clipboardData?.getData("text");
      if (!pasted) return;
      e.preventDefault();
      setText(pasted.trim());
      boxRef.current?.focus();
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  // Analytics: coarse labels only, never the input.
  useEffect(() => {
    if (!outcome) return;
    if (outcome.status === "error") {
      if (outcome.code !== "invalid") trackEvent("decode_error", { chain: outcome.chain, code: outcome.code });
      return;
    }
    const d = outcome.decoded;
    trackEvent("decode", {
      chain: outcome.chain,
      format: outcome.format,
      kind: d.kind,
      type: d.kind === "wire" ? "wire" : d.result.typeName,
      unknown: unknownBucket(d.kind === "wire" ? 0 : d.result.unknownFieldCount),
      source: initial.link ?? "paste",
    });
    if (initial.link && !linkTracked.current) {
      linkTracked.current = true;
      trackEvent("link_open", { chain: outcome.chain, link: initial.link });
    }
  }, [outcome, initial.link]);

  const ok = outcome?.status === "ok" ? outcome : undefined;

  function shareLink(): ShareLink | undefined {
    if (!ok) return undefined;
    const origin = window.location.origin;
    if (ok.format === "txhash" && ok.tx) return { url: txLink(ok.chain, ok.tx.hash, origin), kind: "tx" };
    const opts: { typeName?: string; queryPath?: string; base: string } = { base: origin };
    if (pin?.kind === "query") opts.queryPath = pin.value;
    else if (pin?.kind === "type") opts.typeName = pin.value;
    else if (ok.decoded.kind === "tx") opts.typeName = TX_RAW;
    const link = payloadLink(ok.chain, ok.bytes, opts);
    return { url: link.url, kind: link.fragment ? "fragment" : "payload" };
  }

  function copyJson() {
    if (!ok || ok.decoded.kind === "wire") return;
    void navigator.clipboard.writeText(JSON.stringify(ok.decoded.result.json, null, 2)).then(
      () => toast.success("JSON copied"),
      () => toast.error("Your browser blocked clipboard access. Use the JSON tab to select it."),
    );
  }

  function runExample(ex: Example) {
    trackEvent("example_click", { chain: ex.chain, example: ex.id });
    setChain(ex.chain);
    setPin(ex.queryPath ? { kind: "query", value: ex.queryPath } : undefined);
    setText(ex.text);
  }

  const modKey = useModKey();
  const badge = sniffed.kind === "empty" ? undefined : FORMAT_LABEL[sniffed.kind];

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-lg border bg-card shadow-xs focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
        <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <ChainPicker
            value={chain}
            onChange={(c) => {
              setChain(c);
              setPin(undefined);
            }}
          />
          <PinPicker chain={chain} pin={pin} onChange={setPin} />
          <div className="ml-auto flex items-center gap-2">
            {loading ? <LoaderCircleIcon className="size-4 animate-spin text-muted-foreground" aria-label="Decoding" /> : null}
            {badge ? (
              <span
                className={cn(
                  "rounded border px-1.5 py-0.5 font-mono text-[11px]",
                  sniffed.kind === "invalid" || sniffed.kind === "json" ? "border-warning/40 text-warning" : "text-muted-foreground",
                )}
              >
                {badge}
                {sniffed.kind === "hex" || sniffed.kind === "base64" ? ` · ${sniffed.bytes.length} B` : ""}
              </span>
            ) : null}
          </div>
        </div>
        <label htmlFor="decoder-input" className="sr-only">
          Bytes or tx hash to decode
        </label>
        <textarea
          id="decoder-input"
          ref={boxRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoFocus={!initial.text}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          placeholder={`Paste a ${chainLabel(chain)} tx hash, raw tx bytes, an Any or a query response (base64 or hex)`}
          rows={4}
          className="block max-h-64 min-h-24 w-full resize-y bg-transparent px-3 py-3 font-mono text-[13px] leading-relaxed [overflow-wrap:anywhere] outline-none placeholder:text-muted-foreground/70"
        />
        <div className="flex min-h-9 items-center justify-between gap-3 border-t px-3 py-1.5 text-xs text-muted-foreground">
          <p className="hidden sm:block">
            Paste anywhere on the page with <Kbd>{modKey}</Kbd> <Kbd>V</Kbd>
          </p>
          <p className="sm:hidden">Base64, hex or a tx hash</p>
          <button
            type="button"
            disabled={!text}
            onClick={() => {
              setText("");
              setPin(undefined);
              boxRef.current?.focus();
            }}
            className="rounded px-1.5 py-0.5 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:invisible"
          >
            Clear
          </button>
        </div>
      </div>

      <div aria-live="polite" className={cn("min-h-40 transition-opacity duration-150", loading && outcome && "opacity-60")}>
        {!text.trim() ? (
          <Examples onPick={runExample} />
        ) : !outcome ? (
          <ResultSkeleton />
        ) : outcome.status === "error" ? (
          <ErrorPanel outcome={outcome} />
        ) : (
          <ResultPanel
            outcome={outcome}
            getShareLink={shareLink}
            onShare={(l) => trackEvent("share_click", { chain: outcome.chain, link: l.kind })}
            onCopyJson={copyJson}
            onPickType={(t) => setPin({ kind: "type", value: t })}
          />
        )}
      </div>
    </div>
  );
}

function ResultSkeleton() {
  return (
    <div className="animate-pulse space-y-3 rounded-lg border bg-card p-4" aria-label="Decoding">
      <div className="h-5 w-48 rounded bg-muted" />
      <div className="h-3 w-72 rounded bg-muted" />
      <div className="h-24 rounded bg-muted/70" />
    </div>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted px-1 font-sans text-[11px] font-medium text-foreground/80">
      {children}
    </kbd>
  );
}

/** "⌘" on Apple platforms, "Ctrl" elsewhere. Resolved after mount so server and client markup match. */
const noopSubscribe = () => () => {};
function useModKey(): string {
  return useSyncExternalStore(
    noopSubscribe,
    () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl"),
    () => "Ctrl",
  );
}
