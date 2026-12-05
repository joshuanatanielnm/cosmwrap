import { ChevronLeftIcon, CircleAlertIcon } from "lucide-react";
import Link from "next/link";

export function LinkNotice({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className="flex gap-3 rounded-lg border border-warning/40 bg-warning/5 p-4 text-sm">
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
      <div className="space-y-1">{children}</div>
    </div>
  );
}

export function PageShell({ title, children }: { title: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="space-y-2">
        <Link
          href="/"
          className="-ml-1 inline-flex items-center gap-0.5 rounded-sm pr-1 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeftIcon className="size-4" aria-hidden />
          New decode
        </Link>
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
      </div>
      {children}
    </div>
  );
}

export function DecoderSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="h-40 animate-pulse rounded-lg border bg-card" />
      <div className="h-64 animate-pulse rounded-lg border bg-card" />
    </div>
  );
}
