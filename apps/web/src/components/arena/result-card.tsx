import { Pill } from "@/components/pill";
import { formatCost, formatCount, formatLatency } from "@/lib/format";
import type { ArenaModelResult } from "@/lib/schemas/arena";

export function ResultCard({
  result,
  isWinner,
  voteDisabled,
  onVote,
}: {
  result: ArenaModelResult;
  isWinner: boolean;
  voteDisabled: boolean;
  onVote: () => void;
}) {
  return (
    <article
      className={`flex min-w-0 flex-col gap-4 rounded-lg border bg-surface p-4 ${isWinner ? "border-accent" : "border-border"}`}
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="min-w-0 text-sm font-medium break-words">{result.modelId}</h3>
        {result.response !== null && (
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs ${
              result.validJson ? "border-accent/50 text-accent" : "border-border text-muted"
            }`}
          >
            {result.validJson ? "Valid JSON" : "Not JSON"}
          </span>
        )}
      </header>
      <dl className="flex flex-wrap gap-2">
        <Pill label="Latency" value={formatLatency(result.latencyMs)} />
        <Pill label="Cost" value={formatCost(result.costUsd)} />
        <Pill label="Tokens" value={formatCount(result.promptTokens + result.completionTokens)} />
      </dl>
      {result.error && <p className="text-sm break-words text-danger">{result.error}</p>}
      {result.response !== null && (
        <pre className="flex-1 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap">
          {result.response}
        </pre>
      )}
      <button
        type="button"
        onClick={onVote}
        disabled={voteDisabled || result.response === null}
        className={`mt-auto rounded-md border px-3 py-1.5 text-sm ${
          isWinner
            ? "border-accent text-accent"
            : "border-border hover:not-disabled:bg-raised disabled:text-muted"
        }`}
      >
        {isWinner ? "Your pick" : `Vote for ${result.modelId}`}
      </button>
    </article>
  );
}
