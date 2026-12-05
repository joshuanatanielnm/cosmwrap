"use client";

import { useSyncExternalStore } from "react";
import { Decoder } from "@/components/decoder";
import { DecoderSkeleton, LinkNotice } from "@/components/link-notice";

function subscribe(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

/** Payload links: bytes come from `?b=` or, for big payloads, from `#b=` (never sent to the server). */
export function PayloadDecoder(props: {
  valid: boolean;
  requestedChain?: string | undefined;
  chain?: string;
  b?: string;
  t?: string;
  q?: string;
}) {
  // null on the server and during hydration: the fragment is only known in the browser.
  const hash = useSyncExternalStore<string | null>(subscribe, () => window.location.hash, () => null);
  if (hash === null && !props.b && props.valid) return <DecoderSkeleton />;
  const fromFragment = new URLSearchParams((hash ?? "").replace(/^#/, "")).get("b") ?? undefined;
  const b = props.b ?? fromFragment;
  const link = props.b ? "payload" : fromFragment ? "fragment" : undefined;

  if (!props.valid || !b) {
    return (
      <>
        <LinkNotice>
          <p className="font-medium">
            {!props.valid && props.requestedChain
              ? `This link points at "${props.requestedChain}", which we do not decode yet, or its data is malformed.`
              : "This link has no payload in it."}
          </p>
          <p className="text-muted-foreground">Paste the bytes below, or ask whoever sent it for the full link.</p>
        </LinkNotice>
        <Decoder initial={props.chain ? { chain: props.chain } : {}} />
      </>
    );
  }
  return (
    <Decoder
      key={b}
      initial={{
        ...(props.chain ? { chain: props.chain } : {}),
        text: b,
        ...(props.t ? { typeName: props.t } : {}),
        ...(props.q ? { queryPath: props.q } : {}),
        ...(link ? { link } : {}),
      }}
    />
  );
}
