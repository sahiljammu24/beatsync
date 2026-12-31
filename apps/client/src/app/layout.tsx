import { PostHogProvider } from "@/components/PostHogProvider";
import TQProvider from "@/components/TQProvider";
import { Toaster } from "@/components/ui/sonner";
import { IS_DEMO_MODE } from "@/lib/demo";
import { cn } from "@/lib/utils";
import { Analytics } from "@vercel/analytics/react";
import type { Metadata, Viewport } from "next";
import { Archivo, Geist_Mono } from "next/font/google";
import { headers } from "next/headers";
import { ThemeProvider } from "next-themes";
import "./globals.css";

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  axes: ["wdth"],
});

const metadata: Metadata = {
  title: "PlayTogether",
  description:
    "Turn every device into a synchronized speaker. PlayTogether plays the same music on all of them at the same moment. Host a listening party today!",
  keywords: ["music", "sync", "audio", "collaboration", "real-time"],
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PlayTogether",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f7f4" },
    { media: "(prefers-color-scheme: dark)", color: "#202020" },
  ],
};

// Link previews need full addresses, so they use whichever host the page was opened on
export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const protocol = requestHeaders.get("x-forwarded-proto")?.split(",")[0] ?? "http";
  return { ...metadata, metadataBase: new URL(`${protocol}://${requestHeaders.get("host")}`) };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={cn(
          geistMono.variable,
          archivo.variable,
          "antialiased font-sans selection:bg-primary-800 selection:text-white"
        )}
      >
        <ThemeProvider attribute="data-theme" disableTransitionOnChange>
          <PostHogProvider>
            <TQProvider>
              {children}
              <Toaster />
              {/* The script only exists on Vercel */}
              {!IS_DEMO_MODE && process.env.VERCEL && <Analytics />}
            </TQProvider>
          </PostHogProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
