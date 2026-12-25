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
    <>
      <div className="flex flex-wrap gap-2">
        <dl className="contents">
          <Pill label="Latency" value={formatLatency(result.latencyMs)} />
          <Pill label="Cost" value={formatCost(result.costUsd)} />
          <Pill label="Tokens" value={formatCount(result.promptTokens + result.completionTokens)} />
        </dl>
        {result.response !== null && (
          <span
            className={`rounded-full border px-3 py-1 text-xs ${
              result.validJson ? "border-accent/40 bg-accent/10 text-accent" : "border-border text-muted"
            }`}
          >
            {result.validJson ? "Valid JSON" : "Not JSON"}
          </span>
        )}
      </div>
      {result.error && <p className="text-sm break-words text-danger">{result.error}</p>}
      {result.response !== null && (
        <>
          <pre className="flex-1 rounded-lg border border-border bg-background p-4 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap">
            {result.response}
          </pre>
          <button
            type="button"
            onClick={onVote}
            disabled={voteDisabled}
            aria-label={isWinner ? `${result.modelId} is the winner` : `Vote for ${result.modelId}`}
            className={`self-start rounded-md border px-3 py-1.5 text-sm font-medium ${
              isWinner
                ? "border-accent text-accent"
                : "border-border bg-raised enabled:hover:border-muted disabled:text-muted"
            }`}
          >
            {isWinner ? "Winner" : "Vote Winner"}
          </button>
        </>
      )}
    </>
  );
}
