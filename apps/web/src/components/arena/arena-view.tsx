"use client";

import { Fragment, useState } from "react";
import { PageHeader } from "@/components/page-header";
import { ResizeHandle } from "@/components/resize-handle";
import { ErrorState, LoadingState } from "@/components/states";
import { runArenaComparison, voteArenaWinner } from "@/lib/api/services";
import type { ArenaComparisonResult, ArenaRunRequest } from "@peek/shared";
import { useActiveProject, usePeekStore } from "@/lib/store";
import { ResultCard } from "./result-card";

const DEFAULT_MODELS: ArenaRunRequest["models"] = ["gemini-3.8-flash", "openai/gpt-oss-120b"];
/** Offered even when the project has no trace of them. */
const OTHER_MODELS = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"];
const FIELD_CLASS =
  "field-sizing-content resize-none rounded-md bg-transparent px-2 py-1 font-mono text-[13px] leading-relaxed placeholder:text-muted";

type Run =
  | { status: "idle" | "loading" }
  | { status: "error"; message: string }
  | { status: "success"; comparison: ArenaComparisonResult };

type Vote =
  | { status: "none" | "pending" }
  | { status: "saved"; modelId: string }
  | { status: "error"; message: string };

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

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
  const [models, setModels] = useState(DEFAULT_MODELS);
  const [run, setRun] = useState<Run>({ status: "idle" });
  const [vote, setVote] = useState<Vote>({ status: "none" });
  const running = run.status === "loading";
  const canRun = project !== undefined && prompt.trim() !== "" && !running;
  const options = [...new Set([...DEFAULT_MODELS, ...OTHER_MODELS, ...models, ...(project?.models ?? [])])];

  async function runComparison() {
    if (!project || !canRun) return;
    setRun({ status: "loading" });
    setVote({ status: "none" });
    try {
      const comparison = await runArenaComparison({
        projectId: project.id,
        systemPrompt: systemPrompt.trim() || null,
        prompt,
        models,
      });
      setRun({ status: "success", comparison });
    } catch (error) {
      setRun({ status: "error", message: messageOf(error) });
    }
  }

  async function submitVote(runId: string, modelId: string) {
    setVote({ status: "pending" });
    try {
      const saved = await voteArenaWinner(runId, modelId);
      setVote({ status: "saved", modelId: saved.modelId });
    } catch (error) {
      setVote({ status: "error", message: messageOf(error) });
    }
  }

  function selectModel(index: number, model: string) {
    setModels(([first, second]) => (index === 0 ? [model, second] : [first, model]));
    // The displayed answers belong to the previous pair of models.
    setRun({ status: "idle" });
  }

  return (
    <>
      <PageHeader title="Arena" description="Compare model performance and outputs side by side on the same prompt" />
      <div className="flex flex-col gap-5 p-6">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void runComparison();
          }}
          className="rounded-lg border border-border bg-surface"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
            <h2 className="font-medium">Prompt / Input</h2>
            <button
              type="submit"
              disabled={!canRun}
              className="rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-background enabled:hover:bg-accent/90 disabled:bg-raised disabled:text-muted"
            >
              {running ? "Running…" : "Run Comparison"}
            </button>
          </div>
          <div className="flex flex-col gap-3 p-4">
            <div className="flex flex-col gap-1">
              <label htmlFor="arena-system" className="px-2 font-mono text-[13px] text-warning">
                system:
              </label>
              <textarea
                id="arena-system"
                value={systemPrompt}
                onChange={(event) => setSystemPrompt(event.target.value)}
                placeholder="Optional instructions for both models"
                className={FIELD_CLASS}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="arena-prompt" className="px-2 font-mono text-[13px] text-warning">
                user:
              </label>
              <textarea
                id="arena-prompt"
                required
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="Write the prompt to send to both models"
                className={`${FIELD_CLASS} min-h-24`}
              />
            </div>
          </div>
        </form>

        {run.status === "error" && <ErrorState message={run.message} onRetry={runComparison} />}

        <div className="grid gap-5 lg:grid-cols-[minmax(0,var(--panel-arena,1fr))_1.25rem_minmax(0,1fr)] lg:gap-x-0">
          {models.map((model, index) => {
            const result = run.status === "success" ? run.comparison.results[index] : undefined;
            const isWinner = vote.status === "saved" && vote.modelId === model;
            return (
              <Fragment key={index}>
                <section
                  aria-label={model}
                  className={`flex min-w-0 flex-col gap-4 rounded-lg border bg-surface p-4 ${isWinner ? "border-accent" : "border-border"}`}
                >
                  <select
                    aria-label={index === 0 ? "First model" : "Second model"}
                    value={model}
                    disabled={running}
                    onChange={(event) => selectModel(index, event.target.value)}
                    className="max-w-full self-start rounded-md border border-border bg-surface py-1.5 pr-8 pl-3 text-sm"
                  >
                    {options.map((option) => (
                      <option key={option} disabled={option === models[1 - index]}>
                        {option}
                      </option>
                    ))}
                  </select>
                  {running && <LoadingState label={`Waiting for ${model}`} />}
                  {run.status === "idle" && (
                    <p className="py-8 text-center text-sm text-muted">Run a comparison to see this model&apos;s answer.</p>
                  )}
                  {run.status === "success" && result && (
                    <ResultCard
                      result={result}
                      isWinner={isWinner}
                      voteDisabled={vote.status === "pending" || vote.status === "saved"}
                      onVote={() => submitVote(run.comparison.runId, model)}
                    />
                  )}
                </section>
                {index === 0 && (
                  <ResizeHandle
                    variable="--panel-arena"
                    label="Resize the first model"
                    unit="%"
                    min={25}
                    max={75}
                    className="hidden lg:block"
                  />
                )}
              </Fragment>
            );
          })}
        </div>
        <p role="status" className="min-h-5 text-sm text-muted">
          {vote.status === "saved" && "Vote saved."}
          {vote.status === "error" && <span className="text-danger">Vote not saved. {vote.message}</span>}
        </p>
      </div>
    </>
  );
}
