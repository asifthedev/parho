import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/literata";
import "./globals.css";
import { GoogleAnalytics } from "@next/third-parties/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { GA_ID } from "@/lib/analytics";

export const metadata: Metadata = {
  title: "Parho — Finish the English books you start",
  description: "Read any English PDF in Roman Urdu, Urdu, Hindi and more. Click any word, ask AI about the page, or just talk.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      {/* Browser extensions (e.g. ColorZilla) add attributes to <body> before React loads. */}
      <body className="min-h-full font-sans" suppressHydrationWarning>
        <TooltipProvider>{children}</TooltipProvider>
      </body>
      {GA_ID && <GoogleAnalytics gaId={GA_ID} />}
    </html>
  );
}
