/** Last segment of a type URL or fully qualified name: `/cosmos.bank.v1beta1.MsgSend` -> `MsgSend`. */
export function shortType(typeName: string): string {
  const t = typeName.replace(/^\//, "").replace(/^repeated /, "");
  return t.slice(t.lastIndexOf(".") + 1);
}

/** `cosmos.bank.v1beta1` from `/cosmos.bank.v1beta1.MsgSend`. */
export function typePackage(typeName: string): string {
  const t = typeName.replace(/^\//, "");
  const i = t.lastIndexOf(".");
  return i < 0 ? "" : t.slice(0, i);
}

export function shortHash(hash: string, n = 6): string {
  return hash.length <= n * 2 + 1 ? hash : `${hash.slice(0, n)}…${hash.slice(-n)}`;
}

export interface CoinLike {
  denom?: unknown;
  amount?: unknown;
}

/** `12.5 ATOM`-style when we know the denom's exponent, else `12500000 uatom`. */
export function formatCoin(c: CoinLike): string {
  const denom = String(c.denom ?? "");
  const amount = String(c.amount ?? "0");
  const known: Record<string, [string, number]> = {
    uatom: ["ATOM", 6],
    uosmo: ["OSMO", 6],
    untrn: ["NTRN", 6],
  };
  const k = known[denom];
  if (k && /^\d+$/.test(amount)) {
    const [sym, exp] = k;
    const padded = amount.padStart(exp + 1, "0");
    const whole = padded.slice(0, -exp);
    const frac = padded.slice(-exp).replace(/0+$/, "");
    return `${whole}${frac ? `.${frac}` : ""} ${sym}`;
  }
  const d = denom.startsWith("ibc/") ? `ibc/${denom.slice(4, 10)}…` : denom;
  return `${amount} ${d}`;
}

export function formatCoins(list: unknown): string {
  if (!Array.isArray(list) || list.length === 0) return "no fee";
  return list.map((c) => formatCoin(c as CoinLike)).join(" + ");
}
