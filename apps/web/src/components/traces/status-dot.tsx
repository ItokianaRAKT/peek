import type { TraceStatus } from "@/lib/schemas/trace";

export function StatusDot({ status, className = "" }: { status: TraceStatus; className?: string }) {
  const failed = status === "error";
  return (
    <span
      role="img"
      aria-label={failed ? "Error" : "Success"}
      className={`inline-block size-2 shrink-0 rounded-full ${failed ? "bg-danger" : "bg-accent"} ${className}`}
    />
  );
}
