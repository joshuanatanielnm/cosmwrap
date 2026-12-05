import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";

function Mark() {
  // Two offset brackets: bytes in, structure out.
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="size-5 text-primary">
      <path d="M8 4H5v16h3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
      <path d="M16 4h3v16h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
      <rect x="10" y="10" width="4" height="4" fill="currentColor" />
    </svg>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 rounded-sm font-medium tracking-tight">
          <Mark />
          <span>Interchain Studio</span>
          <span className="hidden rounded border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:inline">
            decoder
          </span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link
            href="/#agent"
            className="hidden rounded-md px-3 py-2 text-muted-foreground hover:text-foreground sm:inline-block"
          >
            MCP server
          </Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between sm:px-6">
        <p>Decoding runs in your browser. Pasted bytes are never stored or sent to analytics.</p>
        <p className="font-mono">Cosmos Hub · Osmosis · Neutron · local devnet</p>
      </div>
    </footer>
  );
}
