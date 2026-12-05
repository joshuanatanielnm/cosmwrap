import { OG_SIZE, summaryImage } from "@/lib/og";
import { txParams } from "@/lib/params";
import { txSummary } from "@/lib/server-summary";

export const alt = "Decoded Cosmos transaction";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ chain: string; hash: string }> }) {
  const p = txParams.safeParse(await params);
  if (!p.success) return summaryImage(null, { title: "Cosmos transaction" });
  const s = await txSummary(p.data.chain, p.data.hash);
  return summaryImage(s, { chain: p.data.chain, title: "Cosmos transaction" });
}
