import type { Metadata } from "next";
import { ChevronDownIcon } from "lucide-react";
import { AskAgent } from "@/components/ask-agent";
import { Decoder } from "@/components/decoder";
import { homeJsonLd, JsonLd } from "@/components/json-ld";
import { FAQ } from "@/lib/faq";
import { OPEN_GRAPH_BASE, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from "@/lib/site";

const TITLE = `${SITE_TITLE} · ${SITE_NAME}`;

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: { ...OPEN_GRAPH_BASE, url: "/", title: TITLE, description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: SITE_DESCRIPTION },
};

const STEPS = [
  {
    title: "Paste",
    body: "A tx hash, raw tx bytes, a google.protobuf.Any or an ABCI query response, as base64 or hex. Paste anywhere on the page.",
  },
  {
    title: "Decode",
    body: "Runs in your browser against the chain's own Protobuf schema, unpacking every Any. Unknown fields are shown, never dropped.",
  },
  {
    title: "Share",
    body: "Copy a link that decodes again when it is opened, with a preview card for Discord, Slack and X.",
  },
];

/** The first bytes of the Osmosis pool example and what they decode to: the product in one line. */
const HERO_BYTES = "0a d0 02 0a 1a 2f 6f 73 6d 6f 73 69 73 2e 67 61 6d 6d 2e 76 31 62 65 74 61 31 2e 50 6f 6f 6c 12 b1 02";

export default function Home() {
  return (
    <>
      <JsonLd data={homeJsonLd()} />
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <section aria-labelledby="hero-title" className="space-y-6 pt-8 pb-14 sm:pt-12">
          <div className="max-w-3xl space-y-3.5">
            <p aria-hidden className="flex min-w-0 items-center gap-3 font-mono text-xs">
              <span className="min-w-0 truncate text-muted-foreground/70 [mask-image:linear-gradient(to_right,black_70%,transparent)]">
                {HERO_BYTES}
              </span>
              <span className="shrink-0 text-muted-foreground">=</span>
              <span className="shrink-0 text-primary">osmosis.gamm.v1beta1.Pool</span>
            </p>
            <h1 id="hero-title" className="text-3xl font-semibold tracking-[-0.03em] text-balance sm:text-[2.75rem] sm:leading-[1.08]">
              Decode any Cosmos bytes into readable JSON.
            </h1>
            <p className="max-w-2xl text-base text-pretty text-muted-foreground sm:text-lg">
              Paste a tx hash, raw tx bytes, an Any or a query response. It decodes in your browser against the chain&apos;s
              own schema, and every result gets a link you can send. No wallet, no account.
            </p>
          </div>
          <Decoder />
        </section>

        <section id="how" aria-labelledby="how-title" className="scroll-mt-20 border-t py-14">
          <h2 id="how-title" className="sr-only">
            How it works
          </h2>
          <ol className="grid gap-8 sm:grid-cols-3 sm:gap-10">
            {STEPS.map((s, i) => (
              <li key={s.title} className="space-y-2">
                <p className="flex items-center gap-3 font-mono text-xs text-muted-foreground">
                  <span className="flex size-6 items-center justify-center rounded-full border text-foreground">{i + 1}</span>
                  <span aria-hidden className="h-px flex-1 bg-border" />
                </p>
                <h3 className="pt-1 font-medium">{s.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <AskAgent />

        <section id="faq" aria-labelledby="faq-title" className="grid scroll-mt-20 gap-8 py-16 lg:grid-cols-[1fr_2fr]">
          <div className="space-y-2">
            <h2 id="faq-title" className="text-xl font-semibold tracking-tight">
              Questions
            </h2>
            <p className="text-sm text-muted-foreground">What the Decoder does with your bytes, and what it supports.</p>
          </div>
          <div className="divide-y border-y">
            {FAQ.map(({ q, a }) => (
              <details key={q} className="group">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-sm py-4 font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  {q}
                  <ChevronDownIcon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-180"
                  />
                </summary>
                <p className="max-w-prose pb-5 text-sm leading-relaxed text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
