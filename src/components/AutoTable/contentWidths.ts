import { useLayoutEffect, useState, type RefObject } from "react";
import type { AutoColumn } from "./types";

type Widths = Record<string, number>;
type Sample = { key: string; floor: number; natural: number; fixed?: number };

/** Keep explicit widths, shrink flexible columns only down to their unbreakable content. */
export function distributeWidths(samples: Sample[], available: number): Widths {
  let minimum = 0,
    natural = 0,
    fixed = 0;
  for (const s of samples) {
    if (s.fixed != null) fixed += s.fixed;
    else {
      minimum += s.floor;
      natural += s.natural;
    }
  }
  const space = Math.max(minimum, available - fixed);
  const fraction = (space - minimum) / Math.max(1, natural - minimum);
  return Object.fromEntries(
    samples.map((s) => [
      s.key,
      s.fixed ??
        (space >= natural
          ? (s.natural * space) / Math.max(1, natural)
          : s.floor + (s.natural - s.floor) * fraction),
    ]),
  );
}

function measure<T extends object>(
  host: HTMLDivElement,
  columns: readonly AutoColumn<T>[],
  saved: Widths,
) {
  const table = host.querySelector<HTMLTableElement>(":scope > table");
  if (!table || !host.clientWidth) return;
  const samples = new Map(
    columns.map((c) => {
      const floor = Math.max(1, c.minWidth ?? 60);
      const fixed = saved[c.key] ?? c.width;
      return [
        c.key as string,
        {
          key: c.key,
          floor,
          natural: floor,
          fixed: fixed == null ? undefined : Math.max(c.minWidth ?? 1, fixed),
        },
      ];
    }),
  );
  let available = host.clientWidth;
  for (const th of table.querySelectorAll<HTMLElement>(
    ":scope > thead > tr > th:not([data-column-key])",
  ))
    available -= parseFloat(th.style.width) || 44;

  // Batch intrinsic measurements into two layout passes. Never mount hidden copies
  // of user renderers, or scan data outside the current virtual window.
  const cells = table.querySelectorAll<HTMLElement>(
    ":scope > thead > tr > th[data-column-key], :scope > tbody > tr > td[data-column-key]",
  );
  try {
    for (const mode of ["min-content", "max-content"]) {
      table.dataset.measure = mode;
      for (const cell of cells) {
        const sample = samples.get(cell.dataset.columnKey!);
        const inner = cell.firstElementChild;
        if (!sample || sample.fixed != null || !inner) continue;
        const css = getComputedStyle(cell);
        const w = Math.ceil(
          inner.getBoundingClientRect().width +
            (parseFloat(css.paddingLeft) || 0) +
            (parseFloat(css.paddingRight) || 0),
        );
        if (mode === "min-content") sample.floor = Math.max(sample.floor, w);
        sample.natural = Math.max(sample.natural, w);
      }
    }
  } finally {
    delete table.dataset.measure;
  }
  return distributeWidths([...samples.values()], available);
}

export function useContentWidths<T extends object>(
  enabled: boolean,
  scroll: RefObject<HTMLDivElement | null>,
  columns: readonly AutoColumn<T>[],
  saved: Widths,
  size: string | undefined,
  density: string,
) {
  const [widths, setWidths] = useState<Widths>({});
  useLayoutEffect(() => {
    const host = scroll.current;
    if (!enabled || !host) return;
    let frame = 0;
    const update = () => {
      const next = measure(host, columns, saved);
      if (next)
        setWidths((prev) =>
          Object.keys(prev).length === columns.length &&
          columns.every((c) => prev[c.key] === next[c.key])
            ? prev
            : next,
        );
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    };
    update();
    const resize =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(schedule);
    resize?.observe(host);
    const changes = new MutationObserver(schedule);
    changes.observe(host, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    host.addEventListener("load", schedule, true);
    document.fonts?.addEventListener("loadingdone", schedule);
    return () => {
      resize?.disconnect();
      changes.disconnect();
      host.removeEventListener("load", schedule, true);
      document.fonts?.removeEventListener("loadingdone", schedule);
      cancelAnimationFrame(frame);
    };
  }, [enabled, scroll, columns, saved, size, density]);
  return enabled ? widths : saved;
}
