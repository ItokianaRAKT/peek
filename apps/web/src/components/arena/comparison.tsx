"use client";

import { useState } from "react";
import { voteArenaWinner } from "@/lib/api/services";
import type { ArenaComparisonResult } from "@/lib/schemas/arena";
import { ResultCard } from "./result-card";

type Vote = { status: "none" | "pending" | "saved" } | { status: "error"; message: string };

export function Comparison({ comparison }: { comparison: ArenaComparisonResult }) {
  const [vote, setVote] = useState<Vote>({ status: "none" });
  const [winnerId, setWinnerId] = useState<string>();

  async function submitVote(modelId: string) {
    setVote({ status: "pending" });
    try {
      const saved = await voteArenaWinner(comparison.runId, modelId);
      setWinnerId(saved.modelId);
      setVote({ status: "saved" });
    } catch (error) {
      setVote({ status: "error", message: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <section aria-label="Results" className="flex flex-col gap-3">
      <div className="grid gap-4 lg:grid-cols-2">
        {comparison.results.map((result) => (
          <ResultCard
            key={result.modelId}
            result={result}
            isWinner={result.modelId === winnerId}
            voteDisabled={vote.status === "pending" || vote.status === "saved"}
            onVote={() => submitVote(result.modelId)}
          />
        ))}
      </div>
      <p role="status" className="min-h-5 text-sm text-muted">
        {vote.status === "saved" && "Vote saved."}
        {vote.status === "error" && <span className="text-danger">Vote not saved. {vote.message}</span>}
      </p>
    </section>
  );
}
