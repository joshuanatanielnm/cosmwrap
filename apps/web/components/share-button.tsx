"use client";

import { CheckIcon, CopyIcon, Link2Icon } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export interface ShareLink {
  url: string;
  kind: "tx" | "payload" | "fragment";
}

/** Builds the link on open, tries the clipboard, and always shows the link so it can be copied by hand. */
export function ShareButton({ getLink, onShare }: { getLink: () => ShareLink | undefined; onShare: (l: ShareLink) => void }) {
  const [link, setLink] = useState<ShareLink>();
  const [copied, setCopied] = useState(false);

  async function copy(l: ShareLink) {
    try {
      await navigator.clipboard.writeText(l.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Popover
      onOpenChange={(open) => {
        if (!open) return;
        const l = getLink();
        setLink(l);
        setCopied(false);
        if (l) {
          onShare(l);
          void copy(l);
        }
      }}
    >
      <PopoverTrigger asChild>
        <Button size="sm">
          <Link2Icon /> Share link
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(28rem,92vw)] space-y-2">
        <p className="text-sm font-medium">{copied ? "Link copied" : "Share this decode"}</p>
        <div className="flex gap-2">
          <input
            readOnly
            value={link?.url ?? ""}
            aria-label="Share link"
            onFocus={(e) => e.currentTarget.select()}
            className="h-8 min-w-0 flex-1 rounded-md border bg-code px-2 font-mono text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <Button size="sm" variant="outline" onClick={() => link && void copy(link)} aria-label="Copy link">
            {copied ? <CheckIcon className="text-success" /> : <CopyIcon />}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {link?.kind === "tx"
            ? "Opens this tx on any device and decodes it again, with a preview card."
            : link?.kind === "fragment"
              ? "Large payload: the bytes are in the #fragment, so they never reach our server. No preview card."
              : "The bytes are in the link and decode again when it is opened."}
        </p>
      </PopoverContent>
    </Popover>
  );
}
