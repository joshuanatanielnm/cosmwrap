import { CircleAlertIcon } from "lucide-react";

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
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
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
