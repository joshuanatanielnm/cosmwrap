import { AskAgent } from "@/components/ask-agent";
import { Decoder } from "@/components/decoder";

const STEPS = [
  {
    title: "Paste",
    body: "A tx hash, raw tx bytes, a google.protobuf.Any or an ABCI query response. Base64 or hex.",
  },
  {
    title: "Decode",
    body: "Runs in your browser against each chain's own Protobuf schema, Any by Any. Unknown fields are shown, never dropped.",
  },
  {
    title: "Share",
    body: "Copy a link that re-decodes when it is opened, with a preview card for Discord, Slack and X.",
  },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl space-y-14 px-4 py-8 sm:px-6 sm:py-12">
      <section className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            Decode any Cosmos bytes into readable JSON.
          </h1>
          <p className="text-pretty text-muted-foreground">
            Paste it, read it, send a link. Cosmos Hub, Osmosis, Neutron and your local devnet, no wallet or account.
          </p>
        </div>
        <Decoder />
      </section>

      <section aria-label="How it works" className="grid gap-6 sm:grid-cols-3">
        {STEPS.map((s, i) => (
          <div key={s.title} className="space-y-1.5">
            <p className="font-mono text-xs text-muted-foreground">0{i + 1}</p>
            <h2 className="font-medium">{s.title}</h2>
            <p className="text-sm text-muted-foreground">{s.body}</p>
          </div>
        ))}
      </section>

      <AskAgent />
    </div>
  );
}
