import type { Metadata } from "next";
import { EmptyState } from "@/components/states";

export const metadata: Metadata = { title: "Traces" };

export default function TracesPage() {
  return <EmptyState title="Traces" description="This view is coming in its own feature branch." />;
}
