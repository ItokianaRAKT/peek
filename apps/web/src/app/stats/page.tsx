import type { Metadata } from "next";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Stats" };

export default function StatsPage() {
  return <EmptyState title="Stats" description="This view is coming in its own feature branch." />;
}
