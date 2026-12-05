import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { CHAINS } from "@/lib/chains";
import { AUTHOR } from "@/lib/site";

export function Mark({ className = "size-5" }: { className?: string }) {
  // Two brackets around a byte: bytes in, structure out.
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={`${className} text-primary`}>
      <path d="M8 4H5v16h3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
      <path d="M16 4h3v16h-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="square" />
      <rect x="10" y="10" width="4" height="4" fill="currentColor" />
    </svg>
  );
}

const NAV = [
  { href: "/#how", label: "How it works", wide: true },
  { href: "/#agent", label: "MCP server" },
  { href: "/#faq", label: "FAQ" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur-md supports-[backdrop-filter]:bg-background/70">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          aria-label="Cosmwrap Decoder, home"
          className="-mx-1 flex items-center gap-2 rounded-md px-1 py-1 font-medium tracking-tight focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Mark />
          <span>Cosmwrap</span>
          <span className="hidden rounded border px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground sm:inline">
            decoder
          </span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-0.5 text-sm">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={`${n.wide ? "hidden md:inline-block" : "inline-block"} rounded-md px-2.5 py-2 text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-3`}
            >
              {n.label}
            </Link>
          ))}
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-[1.4fr_1fr_1fr] sm:px-6">
        <div className="space-y-3">
          <Link href="/" className="inline-flex items-center gap-2 font-medium tracking-tight">
            <Mark className="size-4" />
            Cosmwrap
          </Link>
          <p className="max-w-xs text-muted-foreground">
            Decoding runs in your browser. Pasted bytes are never stored or sent to analytics.
          </p>
          <p className="text-muted-foreground">
            Built by{" "}
            <a
              href={AUTHOR.url}
              target="_blank"
              rel="author noopener"
              className="font-medium text-foreground underline decoration-border underline-offset-4 transition-colors hover:text-primary hover:decoration-primary"
            >
              {AUTHOR.name}
            </a>
          </p>
        </div>
        <div className="space-y-3">
          <h2 className="text-xs font-medium text-muted-foreground">Product</h2>
          <ul className="space-y-2">
            <li>
              <Link href="/" className="hover:text-primary">
                Decoder
              </Link>
            </li>
            <li>
              <Link href="/#agent" className="hover:text-primary">
                MCP server for agents
              </Link>
            </li>
            <li>
              <Link href="/#faq" className="hover:text-primary">
                FAQ
              </Link>
            </li>
          </ul>
        </div>
        <div className="space-y-3">
          <h2 className="text-xs font-medium text-muted-foreground">Chains</h2>
          <ul className="space-y-2">
            {CHAINS.map((c) => (
              <li key={c.name} className="flex items-baseline justify-between gap-3 sm:justify-start">
                <span>{c.prettyName}</span>
                <span className="font-mono text-xs text-muted-foreground">{c.chainId}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </footer>
  );
}
