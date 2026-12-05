import { ImageResponse } from "next/og";
import { chainLabel } from "./chains";
import { shortHash } from "./format";
import { typesLabel, type DecodeSummary } from "./summary";

export const OG_SIZE = { width: 1200, height: 630 };

// Satori cannot read CSS variables or oklch, so the dark-theme tokens are
// repeated here as hex. Keep in step with app/globals.css (.dark).
const C = {
  bg: "#16181c",
  card: "#1c1f24",
  border: "#2b2f36",
  fg: "#eceef1",
  muted: "#9aa1ab",
  accent: "#6fd6d9",
  success: "#6fd69a",
  danger: "#f08a7c",
};

function Mark() {
  return (
    <svg width="40" height="40" viewBox="0 0 24 24">
      <path d="M8 4H5v16h3" fill="none" stroke={C.accent} strokeWidth="2" />
      <path d="M16 4h3v16h-3" fill="none" stroke={C.accent} strokeWidth="2" />
      <rect x="10" y="10" width="4" height="4" fill={C.accent} />
    </svg>
  );
}

function Frame({ children, chain }: { children: React.ReactNode; chain?: string }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        background: C.bg,
        color: C.fg,
        padding: "64px 72px",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30 }}>
          <Mark />
          <span>Interchain Studio</span>
        </div>
        {chain ? (
          <div
            style={{
              display: "flex",
              fontSize: 26,
              color: C.muted,
              border: `2px solid ${C.border}`,
              borderRadius: 999,
              padding: "8px 22px",
            }}
          >
            {chainLabel(chain)}
          </div>
        ) : null}
      </div>
      {children}
      <div style={{ display: "flex", fontSize: 24, color: C.muted }}>Decoded with Interchain Studio</div>
    </div>
  );
}

export function summaryImage(s: DecodeSummary | null, fallback: { chain?: string; title: string }) {
  if (!s) {
    return new ImageResponse(
      (
        <Frame {...(fallback.chain ? { chain: fallback.chain } : {})}>
          <div style={{ display: "flex", fontSize: 64, fontWeight: 600, lineHeight: 1.15, maxWidth: 1000 }}>
            {fallback.title}
          </div>
        </Frame>
      ),
      OG_SIZE,
    );
  }
  const title = s.kind === "tx" ? typesLabel(s.types) : s.kind === "wire" ? "Raw protobuf" : (s.types[0] ?? "Message");
  const rows: [string, string, string?][] = [];
  if (s.kind === "tx") {
    rows.push(["Fee", s.fee ?? "no fee"]);
    if (s.failed !== undefined) rows.push(["Status", s.failed ? "Failed" : "Success", s.failed ? C.danger : C.success]);
    if (s.hash) rows.push(["Tx", shortHash(s.hash, 8)]);
  }
  return new ImageResponse(
    (
      <Frame chain={s.chain}>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          <div style={{ display: "flex", fontSize: 30, color: C.accent }}>
            {s.kind === "tx" ? `Transaction · ${s.types.length} message${s.types.length === 1 ? "" : "s"}` : "Decoded payload"}
          </div>
          <div style={{ display: "flex", fontSize: 76, fontWeight: 700, letterSpacing: -1, lineHeight: 1.05, maxWidth: 1050 }}>
            {title}
          </div>
          {rows.length ? (
            <div style={{ display: "flex", gap: 56, marginTop: 8 }}>
              {rows.map(([k, v, color]) => (
                <div key={k} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <span style={{ fontSize: 22, color: C.muted }}>{k}</span>
                  <span style={{ fontSize: 34, color: color ?? C.fg, fontFamily: "monospace" }}>{v}</span>
                </div>
              ))}
            </div>
          ) : null}
        </div>
      </Frame>
    ),
    OG_SIZE,
  );
}
