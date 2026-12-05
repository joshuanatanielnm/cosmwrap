import type { Metadata } from "next";
import { Suspense } from "react";
import { DecoderSkeleton, PageShell } from "@/components/link-notice";
import { PayloadDecoder } from "@/components/payload-decoder";
import { chainLabel } from "@/lib/chains";
import { OPEN_GRAPH_BASE } from "@/lib/site";
import { first, payloadParams } from "@/lib/params";
import { payloadSummary } from "@/lib/server-summary";
import { typesLabel } from "@/lib/summary";

type Search = Record<string, string | string[] | undefined>;

function parse(search: Search) {
  return payloadParams.safeParse({ c: first(search.c), b: first(search.b), t: first(search.t), q: first(search.q) });
}

export async function generateMetadata({ searchParams }: PageProps<"/d">): Promise<Metadata> {
  const p = parse(await searchParams);
  if (!p.success) return { title: "Decoded payload", robots: { index: false } };
  const { c, b, t, q } = p.data;
  const s = b ? await payloadSummary(c, b, { ...(t ? { typeName: t } : {}), ...(q ? { queryPath: q } : {}) }) : null;
  const title = s ? `${s.kind === "tx" ? typesLabel(s.types) : (s.types[0] ?? "Raw protobuf")} on ${chainLabel(c)}` : `Payload on ${chainLabel(c)}`;
  const description = "Cosmos bytes decoded in the browser. The link re-decodes when it is opened.";
  const meta: Metadata = { title, description, robots: { index: false }, openGraph: { ...OPEN_GRAPH_BASE, title, description }, twitter: { title, description } };
  if (b) {
    const og = new URLSearchParams({ c, b });
    if (t) og.set("t", t);
    if (q) og.set("q", q);
    const image = { url: `/api/og?${og.toString()}`, width: 1200, height: 630, alt: title };
    meta.openGraph = { ...meta.openGraph, images: [image] };
    meta.twitter = { ...meta.twitter, images: [image] };
  }
  return meta;
}

export default function PayloadPage({ searchParams }: PageProps<"/d">) {
  return (
    <Suspense
      fallback={
        <PageShell title="Decoded payload">
          <DecoderSkeleton />
        </PageShell>
      }
    >
      <PayloadFromSearch searchParams={searchParams} />
    </Suspense>
  );
}

async function PayloadFromSearch({ searchParams }: { searchParams: Promise<Search> }) {
  const search = await searchParams;
  const p = parse(search);
  const chain = p.success ? p.data.c : undefined;
  return (
    <PageShell title={chain ? <>Payload on {chainLabel(chain)}</> : "Decoded payload"}>
      <PayloadDecoder
        valid={p.success}
        requestedChain={first(search.c)}
        {...(p.success
          ? {
              chain: p.data.c,
              ...(p.data.b ? { b: p.data.b } : {}),
              ...(p.data.t ? { t: p.data.t } : {}),
              ...(p.data.q ? { q: p.data.q } : {}),
            }
          : {})}
      />
    </PageShell>
  );
}
