import type { TraceStatus } from "@/lib/schemas/trace";

export function StatusBadge({ status }: { status: TraceStatus }) {
  const failed = status === "error";
  return (
    <span className={`flex items-center gap-1.5 text-xs ${failed ? "text-danger" : "text-muted"}`}>
      <span aria-hidden className={`size-2 rounded-full ${failed ? "bg-danger" : "bg-accent"}`} />
      {failed ? "Error" : "Success"}
    </span>
  );
}
