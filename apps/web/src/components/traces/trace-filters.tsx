"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import type { TraceFilters, TraceStatus } from "@/lib/schemas/trace";

const SEARCH_DELAY_MS = 250;
const CHIP_CLASS = "rounded-full border border-border py-1 text-xs";

const STATUS_CHIPS: { label: string; status: TraceStatus | undefined }[] = [
  { label: "All", status: undefined },
  { label: "Errors", status: "error" },
  { label: "Success", status: "success" },
];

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
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = setTimeout(
      () => onChange((current) => ({ ...current, search: search.trim() || undefined })),
      SEARCH_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [search, onChange]);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  return (
    <div className="flex flex-col gap-3 border-b border-border p-4">
      <div className="relative">
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
        <input
          ref={searchRef}
          type="search"
          aria-label="Search traces"
          aria-keyshortcuts="Meta+K Control+K"
          placeholder="Search traces… (⌘K)"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full rounded-md border border-border bg-surface py-2 pr-3 pl-9 text-sm placeholder:text-muted"
        />
      </div>
      <div className="flex flex-wrap gap-2">
        {STATUS_CHIPS.map(({ label, status }) => {
          const active = filters.status === status;
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              onClick={() => onChange((current) => ({ ...current, status }))}
              className={`${CHIP_CLASS} px-3 ${active ? "bg-raised" : "text-muted hover:text-foreground"}`}
            >
              {label}
            </button>
          );
        })}
        <select
          aria-label="Model"
          value={filters.model ?? ""}
          onChange={(event) => {
            const model = event.target.value || undefined;
            onChange((current) => ({ ...current, model }));
          }}
          className={`${CHIP_CLASS} min-w-0 bg-background pr-8 pl-3 ${filters.model ? "" : "text-muted"}`}
        >
          <option value="">Models</option>
          {models.map((model) => (
            <option key={model}>{model}</option>
          ))}
        </select>
      </div>
    </div>
  );
}
