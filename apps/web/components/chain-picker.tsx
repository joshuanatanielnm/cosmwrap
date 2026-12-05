"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CHAINS } from "@/lib/chains";

export function ChainPicker({ value, onChange }: { value: string; onChange: (chain: string) => void }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="Chain" className="min-w-32 font-medium">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {CHAINS.map((c) => (
          <SelectItem key={c.name} value={c.name}>
            <span>{c.prettyName}</span>
            <span className="font-mono text-xs text-muted-foreground in-data-[slot=select-value]:hidden">{c.chainId}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
