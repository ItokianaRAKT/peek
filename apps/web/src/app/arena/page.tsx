import type { Metadata } from "next";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Arena" };

export default function ArenaPage() {
  return <EmptyState title="Arena" description="This view is coming in its own feature branch." />;
}
