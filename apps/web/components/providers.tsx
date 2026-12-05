"use client";

import { Analytics } from "@vercel/analytics/next";
import { ThemeProvider } from "next-themes";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { scrubUrl } from "@/lib/analytics";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem disableTransitionOnChange>
      <TooltipProvider delayDuration={300}>
        {children}
        <Toaster position="bottom-center" />
      </TooltipProvider>
      {/* Payload links carry bytes in the query or fragment; scrub URLs before they leave the page. */}
      <Analytics beforeSend={(e) => ({ ...e, url: scrubUrl(e.url) })} />
    </ThemeProvider>
  );
}
