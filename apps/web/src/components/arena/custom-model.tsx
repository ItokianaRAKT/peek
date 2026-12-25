"use client";

import { useId, useRef, useState } from "react";

const BUTTON_CLASS =
  "shrink-0 rounded-md border border-border px-3 py-1.5 text-sm enabled:hover:bg-raised disabled:text-muted";

/** A button that opens a field to type a model id. Must stay outside any other form. */
export function CustomModel({
  label,
  otherModel,
  disabled,
  onSelect,
}: {
  label: string;
  /** Refused: the two columns compare different models. */
  otherModel: string;
  disabled: boolean;
  onSelect: (model: string) => void;
}) {
  const inputId = useId();
  const toggleRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const model = value.trim();
  const taken = model === otherModel;

  function close() {
    setOpen(false);
    setValue("");
    toggleRef.current?.focus();
  }

  return (
    <>
      <button
        ref={toggleRef}
        type="button"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => (open ? close() : setOpen(true))}
        className={BUTTON_CLASS}
      >
        {open ? "Cancel" : "Custom ID"}
      </button>
      {open && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            onSelect(model);
            close();
          }}
          className="flex w-full flex-wrap items-center gap-2"
        >
          <label htmlFor={inputId} className="w-full text-sm text-muted">
            {label} ID
          </label>
          <input
            id={inputId}
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && close()}
            aria-invalid={taken}
            aria-describedby={`${inputId}-error`}
            className="min-w-0 flex-1 rounded-md border border-border bg-surface px-3 py-1.5 font-mono text-[13px]"
          />
          {/* Disabled, it also blocks Enter in the field. */}
          <button type="submit" disabled={disabled || !model || taken} className={BUTTON_CLASS}>
            Use
          </button>
          <p id={`${inputId}-error`} role="status" className="w-full text-sm text-danger empty:hidden">
            {taken && "The other column already uses this model."}
          </p>
        </form>
      )}
    </>
  );
}
