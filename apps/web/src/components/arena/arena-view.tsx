"use client";

import { useState } from "react";
import { EmptyState, ErrorState, LoadingState } from "@/components/states";
import { runArenaComparison } from "@/lib/api/services";
import type { ArenaComparisonResult, ArenaRunRequest } from "@/lib/schemas/arena";
import { useActiveProject, usePeekStore } from "@/lib/store";
import { Comparison } from "./comparison";

const MODELS: ArenaRunRequest["models"] = ["gemini-2.5-flash", "llama-3.3-70b"];
const FIELD_CLASS =
  "resize-y rounded-md border border-border bg-surface px-3 py-2 font-mono text-[13px] leading-relaxed placeholder:text-muted";

type Run =
  | { status: "idle" | "loading" }
  | { status: "error"; message: string }
  | { status: "success"; comparison: ArenaComparisonResult };

export function ArenaView() {
  const draftKey = usePeekStore((state) => state.arenaDraft.key);
  // The key drops the previous prompt and results when a trace is replayed.
  return <Playground key={draftKey} />;
}

function Playground() {
  const draft = usePeekStore((state) => state.arenaDraft);
  const project = useActiveProject();
  const [systemPrompt, setSystemPrompt] = useState(draft.systemPrompt);
  const [prompt, setPrompt] = useState(draft.prompt);
  const [run, setRun] = useState<Run>({ status: "idle" });
  const canRun = project !== undefined && prompt.trim() !== "" && run.status !== "loading";

  async function runComparison() {
    if (!project || !canRun) return;
    setRun({ status: "loading" });
    try {
      const comparison = await runArenaComparison({
        projectId: project.id,
        systemPrompt: systemPrompt.trim() || null,
        prompt,
        models: MODELS,
      });
      setRun({ status: "success", comparison });
    } catch (error) {
      setRun({ status: "error", message: error instanceof Error ? error.message : String(error) });
    }
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 p-5">
      <h1 className="text-lg font-medium">Arena</h1>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void runComparison();
        }}
        className="flex flex-col gap-4"
      >
        <label className="flex flex-col gap-1.5 text-sm">
          System prompt (optional)
          <textarea
            rows={2}
            value={systemPrompt}
            onChange={(event) => setSystemPrompt(event.target.value)}
            className={FIELD_CLASS}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          Prompt
          <textarea
            rows={6}
            required
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="Write the prompt to send to both models"
            className={FIELD_CLASS}
          />
        </label>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">{MODELS.join(" vs ")}</p>
          <button
            type="submit"
            disabled={!canRun}
            className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-background hover:not-disabled:bg-accent/90 disabled:bg-raised disabled:text-muted"
          >
            {run.status === "loading" ? "Running…" : "Run Comparison"}
          </button>
        </div>
      </form>

      {run.status === "idle" && (
        <EmptyState title="No comparison yet" description="Run a prompt to see both answers side by side." />
      )}
      {run.status === "loading" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {MODELS.map((model) => (
            <div key={model} className="rounded-lg border border-border">
              <LoadingState label={`Waiting for ${model}`} />
            </div>
          ))}
        </div>
      )}
      {run.status === "error" && <ErrorState message={run.message} onRetry={runComparison} />}
      {run.status === "success" && <Comparison key={run.comparison.runId} comparison={run.comparison} />}
    </div>
  );
}
