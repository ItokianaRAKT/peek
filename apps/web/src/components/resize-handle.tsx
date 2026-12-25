"use client";

import { useRef } from "react";

type Props = {
  /** CSS variable that holds the size of the element just before the handle. */
  variable: `--panel-${string}`;
  label: string;
  /** `%` is a share of the parent's width. */
  unit: "px" | "%";
  min: number;
  max: number;
  className: string;
};

const KEYBOARD_STEP_PX = 24;

/** The user's sizes are saved under the variable's name, and the layout restores them before the first paint. */
export function ResizeHandle({ variable, label, unit, min, max, className }: Props) {
  const grabOffset = useRef(0);

  const panelRect = (handle: HTMLElement) => handle.previousElementSibling!.getBoundingClientRect();

  function measure(handle: HTMLElement) {
    const { width } = panelRect(handle);
    const size = unit === "px" ? width : (width / handle.parentElement!.clientWidth) * 100;
    handle.setAttribute("aria-valuenow", String(Math.round(size)));
  }

  function resize(handle: HTMLElement, width: number) {
    const size = unit === "px" ? width : (width / handle.parentElement!.clientWidth) * 100;
    const value = `${Math.min(max, Math.max(min, size)).toFixed(1)}${unit}`;
    document.documentElement.style.setProperty(variable, value);
    localStorage.setItem(variable, value);
    measure(handle);
  }

  return (
    <div
      ref={(handle) => {
        if (handle) measure(handle);
      }}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      onFocus={(event) => measure(event.currentTarget)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        grabOffset.current = event.clientX - panelRect(event.currentTarget).right;
      }}
      onPointerMove={(event) => {
        const handle = event.currentTarget;
        if (!handle.hasPointerCapture(event.pointerId)) return;
        resize(handle, event.clientX - grabOffset.current - panelRect(handle).left);
      }}
      onDoubleClick={(event) => {
        document.documentElement.style.removeProperty(variable);
        localStorage.removeItem(variable);
        measure(event.currentTarget);
      }}
      onKeyDown={(event) => {
        const step = { ArrowLeft: -KEYBOARD_STEP_PX, ArrowRight: KEYBOARD_STEP_PX }[event.key];
        if (!step) return;
        event.preventDefault();
        resize(event.currentTarget, panelRect(event.currentTarget).width + step);
      }}
      className={`relative z-10 cursor-col-resize touch-none select-none before:absolute before:inset-y-0 before:left-1/2 before:w-0.5 before:-translate-x-1/2 after:absolute after:inset-y-0 after:left-1/2 after:w-3 after:-translate-x-1/2 hover:before:bg-accent active:before:bg-accent focus-visible:outline-none focus-visible:before:bg-accent ${className}`}
    />
  );
}
