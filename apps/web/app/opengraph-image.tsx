import { OG_SIZE, summaryImage } from "@/lib/og";

export const alt = "Interchain Studio: decode any Cosmos bytes into readable JSON";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return summaryImage(null, { title: "Decode any Cosmos bytes into readable JSON." });
}
