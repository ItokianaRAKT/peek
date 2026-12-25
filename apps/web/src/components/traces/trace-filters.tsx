"use client";

import { useEffect, useState } from "react";
import { traceStatusSchema, type TraceFilters } from "@/lib/schemas/trace";

const SEARCH_DELAY_MS = 250;
const SELECT_CLASS = "min-w-0 flex-1 rounded-md border border-border bg-surface px-2 py-1.5 text-sm";

export function TraceFiltersBar({
  models,
  filters,
  onChange,
}: {
  models: string[];
  filters: TraceFilters;
  onChange: React.Dispatch<React.SetStateAction<TraceFilters>>;
}) {
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(
      () => onChange((current) => ({ ...current, search: search.trim() || undefined })),
      SEARCH_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [search, onChange]);

  return (
    <div className="flex flex-col gap-2 border-b border-border p-3">
      <input
        type="search"
        aria-label="Search traces"
        placeholder="Search prompts, responses, IDs"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        className="rounded-md border border-border bg-surface px-2.5 py-1.5 text-sm placeholder:text-muted"
      />
      <div className="flex gap-2">
        <select
          aria-label="Status"
          value={filters.status ?? ""}
          onChange={(event) => {
            const status = traceStatusSchema.safeParse(event.target.value).data;
            onChange((current) => ({ ...current, status }));
          }}
          className={SELECT_CLASS}
        >
          <option value="">All statuses</option>
          <option value="success">Success</option>
          <option value="error">Error</option>
        </select>
        <select
          aria-label="Model"
          value={filters.model ?? ""}
          onChange={(event) => {
            const model = event.target.value || undefined;
            onChange((current) => ({ ...current, model }));
          }}
          className={SELECT_CLASS}
        >
          <option value="">All models</option>
          {models.map((model) => (
            <option key={model}>{model}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
