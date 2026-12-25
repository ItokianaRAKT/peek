import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ResizeHandle } from "@/components/resize-handle";
import { Sidebar } from "@/components/sidebar";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: "Peek", template: "%s · Peek" },
  description: "Local observability and benchmarking for AI models",
};

// Before the first paint, so the panels do not jump from their default size to the user's.
const RESTORE_PANEL_SIZES = `for (const key of Object.keys(localStorage))
  if (key.startsWith("--panel-")) document.documentElement.style.setProperty(key, localStorage.getItem(key));`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      // The script below adds a style that the server does not know.
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
    >
      <body className="flex h-dvh flex-col bg-background text-foreground md:flex-row">
        <script dangerouslySetInnerHTML={{ __html: RESTORE_PANEL_SIZES }} />
        <Sidebar />
        <ResizeHandle
          variable="--panel-sidebar"
          label="Resize the sidebar"
          unit="px"
          min={200}
          max={400}
          className="hidden w-px bg-border md:block"
        />
        <main className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">{children}</main>
      </body>
    </html>
  );
}
