import { compareValues, sortValue } from "../components/AutoTable/features";
import type { AutoColumn, DataSource } from "../components/AutoTable/types";
import { compileQuery } from "../core/query";

const block = 1024;
async function pause(signal: AbortSignal, flushTimers = false) {
  signal.throwIfAborted();
  // Repeated scheduler.yield continuations can starve ordinary timers.
  await new Promise<void>((resolve) => {
    if (flushTimers || typeof MessageChannel === "undefined") {
      setTimeout(resolve, 0);
      return;
    }
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      port2.close();
      resolve();
    };
    port2.postMessage(null);
  });
  signal.throwIfAborted();
}

// Native sort is synchronous. Bound its input, then merge stable runs with
// checkpoints even when only two large runs remain.
async function sortRows<T>(
  rows: T[],
  compare: (a: T, b: T) => number,
  signal: AbortSignal,
) {
  let deadline = performance.now() + 6;
  for (let start = 0; start < rows.length; start += block) {
    const run = rows.slice(start, start + block).sort(compare);
    signal.throwIfAborted();
    for (let i = 0; i < run.length; i++) rows[start + i] = run[i];
    if (performance.now() >= deadline) {
      await pause(signal);
      deadline = performance.now() + 6;
    }
  }
  if (rows.length <= block) return rows;
  let out = new Array<T>(rows.length);
  for (let width = block; width < rows.length; width *= 2) {
    for (let start = 0; start < rows.length; start += 2 * width) {
      const middle = Math.min(start + width, rows.length);
      const end = Math.min(start + 2 * width, rows.length);
      let left = start,
        right = middle;
      for (let i = start; i < end; i++) {
        out[i] =
          right === end ||
          (left < middle && compare(rows[left], rows[right]) <= 0)
            ? rows[left++]
            : rows[right++];
        if ((i + 1) % block === 0 && performance.now() >= deadline) {
          await pause(signal);
          deadline = performance.now() + 6;
        }
      }
    }
    [rows, out] = [out, rows];
  }
  return rows;
}

/** Cooperatively filter, sort and page a flat, immutable local dataset. */
export function createAsyncDataSource<T extends object>(
  data: readonly T[],
  columns: readonly Pick<AutoColumn<T>, "key" | "sort">[] = [],
): DataSource<T> {
  const custom = new Map(columns.map((c) => [c.key, c.sort]));
  return async ({ filter, sort, pageIndex, pageSize }, { signal }) => {
    signal.throwIfAborted();
    const matches = compileQuery(filter);
    const fields = sort.map(({ id, desc }) => {
      const key = id as keyof T;
      const cmp = custom.get(id as AutoColumn<T>["key"]);
      return { key, cmp, desc };
    });
    const compare = (a: T, b: T) => {
      for (const { key, cmp, desc } of fields) {
        const diff = cmp
          ? cmp(a, b)
          : compareValues(sortValue(a[key]), sortValue(b[key]));
        if (diff) return desc ? -diff : diff;
      }
      return 0;
    };
    const offset = pageIndex * pageSize;
    let rows: T[] = [];
    let total = 0;
    let deadline = performance.now() + 6;
    for (let i = 0; i < data.length; i++) {
      if (matches(data[i])) {
        if (fields.length || (total >= offset && rows.length < pageSize))
          rows.push(data[i]);
        total++;
      }
      if (
        (i + 1) % block === 0 &&
        (i + 1 === block || performance.now() >= deadline)
      ) {
        await pause(signal, i + 1 === block);
        deadline = performance.now() + 6;
      }
    }
    if (fields.length) {
      const ordered = await sortRows(rows, compare, signal);
      rows = ordered.slice(offset, offset + pageSize);
    }
    signal.throwIfAborted();
    return { rows, total };
  };
}
