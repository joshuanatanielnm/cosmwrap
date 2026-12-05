const BECH32 = /^([a-z][a-z0-9]{0,82})1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{38,}$/;

/** Small readable hints for strings: addresses, IBC denoms, factory denoms. */
export function hintForString(s: string): string | undefined {
  const m = BECH32.exec(s);
  if (m) {
    const prefix = m[1] ?? "";
    if (prefix.endsWith("valoper")) return `validator address (${prefix})`;
    if (prefix.endsWith("valcons")) return `consensus address (${prefix})`;
    return `address (${prefix})`;
  }
  if (/^ibc\/[0-9A-F]{64}$/.test(s)) return "IBC denom (hash of the transfer path)";
  if (s.startsWith("factory/")) return "tokenfactory denom";
  return undefined;
}
