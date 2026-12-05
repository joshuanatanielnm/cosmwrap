import type { Metadata } from "next";
import { Suspense } from "react";
import { Decoder } from "@/components/decoder";
import { DecoderSkeleton, LinkNotice, PageShell } from "@/components/link-notice";
import { chainLabel } from "@/lib/chains";
import { OPEN_GRAPH_BASE } from "@/lib/site";
import { shortHash } from "@/lib/format";
import { txParams } from "@/lib/params";
import { txSummary } from "@/lib/server-summary";
import { typesLabel } from "@/lib/summary";

export async function generateMetadata({ params }: PageProps<"/[chain]/tx/[hash]">): Promise<Metadata> {
  const p = txParams.safeParse(await params);
  if (!p.success) return { title: "Unknown tx link", robots: { index: false } };
  const { chain, hash } = p.data;
  const s = await txSummary(chain, hash);
  const where = chainLabel(chain);
  const title = s ? `${typesLabel(s.types)} on ${where}` : `Tx ${shortHash(hash)} on ${where}`;
  const description = s
    ? [`${s.types.length} message${s.types.length === 1 ? "" : "s"}`, `fee ${s.fee}`, s.failed ? "failed" : "succeeded", s.memo ? `memo "${s.memo.slice(0, 80)}"` : ""]
        .filter(Boolean)
        .join(" · ")
    : `Decode Cosmos transaction ${hash} on ${where}.`;
  return {
    title,
    description,
    alternates: { canonical: `/${chain}/tx/${hash}` },
    openGraph: { ...OPEN_GRAPH_BASE, title, description },
    twitter: { title, description },
  };
}

export default function TxPage({ params }: PageProps<"/[chain]/tx/[hash]">) {
  return (
    <Suspense
      fallback={
        <PageShell title="Transaction">
          <DecoderSkeleton />
        </PageShell>
      }
    >
      <TxDecoder params={params} />
    </Suspense>
  );
}

async function TxDecoder({ params }: { params: PageProps<"/[chain]/tx/[hash]">["params"] }) {
  const raw = await params;
  const p = txParams.safeParse(raw);
  if (!p.success) {
    const chainOk = txParams.shape.chain.safeParse(raw.chain).success;
    return (
      <PageShell title="Transaction">
        <LinkNotice>
          <p className="font-medium">
            {chainOk ? "That link does not hold a valid tx hash." : `We do not decode "${decodeURIComponent(raw.chain)}" yet.`}
          </p>
          <p className="text-muted-foreground">
            Pick a chain below and paste the hash again. Supported: Cosmos Hub, Osmosis, Neutron and a local devnet.
          </p>
        </LinkNotice>
        <Decoder initial={{ text: decodeURIComponent(raw.hash) }} />
      </PageShell>
    );
  }
  const { chain, hash } = p.data;
  return (
    <PageShell title={<>Transaction on {chainLabel(chain)}</>}>
      <Decoder initial={{ chain, text: hash, link: "tx" }} />
    </PageShell>
  );
}
