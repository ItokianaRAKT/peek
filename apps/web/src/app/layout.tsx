import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ProjectGate } from "@/components/project-gate";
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

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} antialiased`}
    >
      <body className="flex h-dvh flex-col bg-background text-foreground md:flex-row">
        <Sidebar />
        <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
          <ProjectGate>{children}</ProjectGate>
        </main>
      </body>
    </html>
  );
}
