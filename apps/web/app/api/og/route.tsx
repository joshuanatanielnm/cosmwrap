import type { NextRequest } from "next/server";
import { summaryImage } from "@/lib/og";
import { payloadParams } from "@/lib/params";
import { payloadSummary } from "@/lib/server-summary";

/** OG image for payload links (`/d?c=&b=`). Fragment links never reach the server, so they get none. */
export async function GET(req: NextRequest) {
  const p = payloadParams.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!p.success || !p.data.b) return summaryImage(null, { title: "Decoded Cosmos payload" });
  const { c, b, t, q } = p.data;
  const s = await payloadSummary(c, b, { ...(t ? { typeName: t } : {}), ...(q ? { queryPath: q } : {}) });
  const res = summaryImage(s, { chain: c, title: "Decoded Cosmos payload" });
  res.headers.set("Cache-Control", "public, max-age=86400, immutable");
  return res;
}
