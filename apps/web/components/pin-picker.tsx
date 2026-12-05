"use client";

import { listQueryMethods } from "@interchain/core";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { findChain } from "@/lib/chains";
import { shortType } from "@/lib/format";
import { browserLoader } from "@/lib/schemas-browser";
import { cn } from "@/lib/utils";

export type Pin = { kind: "type"; value: string } | { kind: "query"; value: string } | undefined;

interface Option {
  kind: "type" | "query";
  value: string;
}

/** Lists every message type and query method in the chain's schema so a user can override detection. */
function useOptions(chain: string, enabled: boolean): Option[] | undefined {
  const [opts, setOpts] = useState<{ chain: string; list: Option[] }>();
  useEffect(() => {
    if (!enabled || !findChain(chain)) return;
    let live = true;
    void browserLoader()
      .load(chain)
      .then((r) => {
        if (!live || !r.ok) return;
        const reg = r.value.registry;
        const list: Option[] = listQueryMethods(reg).map((m) => ({ kind: "query", value: m.path }));
        for (const t of reg) if (t.kind === "message") list.push({ kind: "type", value: t.typeName });
        setOpts({ chain, list });
      });
    return () => {
      live = false;
    };
  }, [chain, enabled]);
  return opts?.chain === chain ? opts.list : undefined;
}

const LIMIT = 60;

export function PinPicker({ chain, pin, onChange }: { chain: string; pin: Pin; onChange: (pin: Pin) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const options = useOptions(chain, open);
  const matches = useMemo(() => {
    if (!options) return { queries: [], types: [] };
    const needle = q.trim().toLowerCase();
    const hit = (o: Option) => !needle || o.value.toLowerCase().includes(needle);
    return {
      queries: options.filter((o) => o.kind === "query" && hit(o)).slice(0, LIMIT),
      types: options.filter((o) => o.kind === "type" && hit(o)).slice(0, LIMIT),
    };
  }, [options, q]);

  return (
    <div className="flex items-center">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-label="Pin a type or query method"
            className={cn("max-w-[min(26rem,60vw)] justify-between gap-2 font-normal", pin && "rounded-r-none")}
          >
            {pin ? (
              <span className="truncate font-mono text-xs">
                <span className="text-muted-foreground">{pin.kind === "query" ? "query " : "type "}</span>
                {pin.kind === "query" ? pin.value : shortType(pin.value)}
              </span>
            ) : (
              <span className="text-muted-foreground">Auto-detect type</span>
            )}
            <ChevronsUpDownIcon className="size-3.5 opacity-60" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(32rem,92vw)] p-0" align="start">
          <Command shouldFilter={false}>
            <CommandInput placeholder="Search types and query methods…" value={q} onValueChange={setQ} />
            <CommandList className="max-h-80">
              {!options ? <div className="p-3 text-sm text-muted-foreground">Loading schema…</div> : null}
              {options ? <CommandEmpty>No match on this chain.</CommandEmpty> : null}
              {matches.queries.length ? (
                <CommandGroup heading="Query response (method path)">
                  {matches.queries.map((o) => (
                    <PinItem key={o.value} option={o} pin={pin} onSelect={(p) => (onChange(p), setOpen(false))} />
                  ))}
                </CommandGroup>
              ) : null}
              {matches.types.length ? (
                <CommandGroup heading="Message type">
                  {matches.types.map((o) => (
                    <PinItem key={o.value} option={o} pin={pin} onSelect={(p) => (onChange(p), setOpen(false))} />
                  ))}
                </CommandGroup>
              ) : null}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {pin ? (
        <Button
          variant="outline"
          size="icon"
          aria-label="Clear pinned type"
          className="rounded-l-none border-l-0"
          onClick={() => onChange(undefined)}
        >
          <XIcon className="size-3.5" />
        </Button>
      ) : null}
    </div>
  );
}

function PinItem({ option, pin, onSelect }: { option: Option; pin: Pin; onSelect: (p: Pin) => void }) {
  const selected = pin?.kind === option.kind && pin.value === option.value;
  return (
    <CommandItem value={`${option.kind}:${option.value}`} onSelect={() => onSelect(option)} className="font-mono text-xs">
      <CheckIcon className={cn("size-3.5", selected ? "opacity-100" : "opacity-0")} />
      <span className="truncate">{option.value}</span>
    </CommandItem>
  );
}
