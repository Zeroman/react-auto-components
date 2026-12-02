import { useText } from "./i18n";
import { useEffect, useRef, useState } from "react";

const labels = {
  idle: "",
  running: "Running",
  stopped: "Stopped",
  completed: "Completed",
} as const;

/** Count executed callbacks, even when the browser throttles the interval. */
export function useStressRun() {
  const t = useText();
  const timer = useRef<number | undefined>(undefined);
  const started = useRef(0);
  const [progress, setProgress] = useState({
    status: "idle" as keyof typeof labels,
    count: 0,
    total: 0,
    elapsed: 0,
  });

  useEffect(() => () => window.clearInterval(timer.current), []);

  function start(total: number, delay: number, tick: (count: number) => void) {
    window.clearInterval(timer.current);
    started.current = performance.now();
    let count = 0;
    setProgress({ status: "running", count, total, elapsed: 0 });
    timer.current = window.setInterval(() => {
      count += 1;
      tick(count);
      const complete = count === total;
      if (complete) {
        window.clearInterval(timer.current);
        timer.current = undefined;
      }
      setProgress({
        status: complete ? "completed" : "running",
        count,
        total,
        elapsed: Math.round(performance.now() - started.current),
      });
    }, delay);
  }

  function stop() {
    if (timer.current === undefined) return;
    window.clearInterval(timer.current);
    timer.current = undefined;
    const elapsed = Math.round(performance.now() - started.current);
    setProgress((p) => ({ ...p, status: "stopped", elapsed }));
  }

  const summary =
    progress.status === "idle"
      ? ""
      : `${t(labels[progress.status])} · ${progress.count}/${progress.total} · ${progress.elapsed} ms`;
  return { start, stop, running: progress.status === "running", summary };
}
