"use client";

import { useEffect, useState } from "react";
import { getHealth } from "@/lib/api/services";
import { env } from "@/lib/env";

const POLL_MS = 15_000;

const STATUSES = {
  mock: { label: "Mock Mode", dot: "bg-warning" },
  checking: { label: "Checking", dot: "bg-muted" },
  connected: { label: "Connected", dot: "bg-accent" },
  offline: { label: "Offline", dot: "bg-danger" },
};

const { hostname, port, protocol } = new URL(env.NEXT_PUBLIC_PEEK_API_URL);
const isLocal = hostname === "localhost" || hostname === "127.0.0.1";
const displayedPort = port || (protocol === "https:" ? "443" : "80");

export function ServerStatus() {
  const [status, setStatus] = useState<keyof typeof STATUSES>(env.NEXT_PUBLIC_USE_MOCKS ? "mock" : "checking");

  useEffect(() => {
    if (env.NEXT_PUBLIC_USE_MOCKS) return;
    const controller = new AbortController();
    const check = () =>
      getHealth(controller.signal).then(
        () => setStatus("connected"),
        () => {
          if (!controller.signal.aborted) setStatus("offline");
        },
      );
    void check();
    const timer = setInterval(check, POLL_MS);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, []);

  const { label, dot } = STATUSES[status];
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-xs text-muted">
      <p className="flex items-center gap-2">
        <span aria-hidden className={`size-2 rounded-full ${dot}`} />
        {isLocal ? "Local Instance" : hostname} • Port {displayedPort}
      </p>
      <p role="status" className="rounded-full border border-border px-2 py-0.5 text-foreground">
        {label}
      </p>
    </div>
  );
}
