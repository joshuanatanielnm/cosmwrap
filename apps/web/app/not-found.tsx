import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Page not found",
  robots: { index: false },
};

export default function NotFound() {
  return (
    <div className="mx-auto flex max-w-6xl flex-col items-start gap-5 px-4 py-24 sm:px-6">
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="text-3xl font-semibold tracking-tight">There is nothing to decode at this address.</h1>
      <p className="max-w-xl text-muted-foreground">
        Tx links look like <code className="font-mono text-sm text-foreground">/cosmoshub/tx/&lt;hash&gt;</code>. Check the
        link, or paste the hash or bytes into the Decoder.
      </p>
      <Button asChild size="lg">
        <Link href="/">Open the Decoder</Link>
      </Button>
    </div>
  );
}
