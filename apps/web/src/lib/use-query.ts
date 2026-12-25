import { useEffect, useEffectEvent, useState } from "react";

type Settled<T> = { status: "success"; data: T } | { status: "error"; message: string };

/**
 * Runs `load` when `key` changes and drops answers from previous keys.
 * `key` must contain every input that `load` reads.
 */
export function useQuery<T>(key: string, load: (signal: AbortSignal) => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<{ id: string; result: Settled<T> }>();
  const id = `${attempt}:${key}`;
  const run = useEffectEvent(load);

  useEffect(() => {
    const controller = new AbortController();
    const settle = (result: Settled<T>) => {
      if (!controller.signal.aborted) setSettled({ id, result });
    };
    run(controller.signal).then(
      (data) => settle({ status: "success", data }),
      (error) => settle({ status: "error", message: error instanceof Error ? error.message : String(error) }),
    );
    return () => controller.abort();
  }, [id]);

  const result: Settled<T> | { status: "loading" } =
    settled?.id === id ? settled.result : { status: "loading" };
  return { ...result, retry: () => setAttempt((value) => value + 1) };
}
