import { compareValues, sortValue } from "../components/AutoTable/features";
import type {
  AutoColumn,
  DataSource,
  TableSort,
} from "../components/AutoTable/types";
import { cloneValue, equal } from "../core/config";
import { compileQuery, type QueryNode } from "../core/query";

const block = 1024;
const prefix = block / 2;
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

// Equality and membership use Object.is. Structural equality is unsafe for
// object operands (including two distinct Dates at the same instant).
function cacheable(filter: QueryNode): boolean {
  if (filter.kind === "group") return filter.children.every(cacheable);
  const scalar = (v: unknown) =>
    v === null || (typeof v !== "object" && typeof v !== "function");
  return Array.isArray(filter.value) &&
    ["in", "notIn", "between"].includes(filter.operator)
    ? filter.value.every(scalar)
    : scalar(filter.value);
}

/** Cooperatively filter, sort and page a flat, immutable local dataset. */
export function createAsyncDataSource<T extends object>(
  data: readonly T[],
  columns: readonly Pick<AutoColumn<T>, "key" | "sort">[] = [],
): DataSource<T> {
  const custom = new Map(columns.map((c) => [c.key, c.sort]));
  let latest = 0;
  let cache:
    | { filter: QueryNode; sort: TableSort[]; rows: T[]; total: number }
    | undefined;
  return async ({ filter, sort, pageIndex, pageSize }, { signal }) => {
    signal.throwIfAborted();
    const request = ++latest;
    const offset = pageIndex * pageSize;
    const page = (rows: T[], total: number) => ({
      rows: rows.slice(offset, offset + pageSize),
      total,
    });
    const previous = cache && equal(cache.sort, sort) ? cache : undefined;
    const remember = sort.length > 0 && cacheable(filter);
    if (
      previous &&
      remember &&
      equal(previous.filter, filter) &&
      (previous.rows.length === previous.total ||
        offset + pageSize <= previous.rows.length)
    )
      return page(previous.rows, previous.total);
    // Filtering a complete stable order preserves all ties. A partial result
    // must never become the input for a broader or unrelated filter.
    const ordered = previous?.rows.length === data.length;
    const input = ordered ? previous.rows : data;
    const snapshot = remember ? cloneValue({ filter, sort }) : undefined;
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
    // Stable sort a bounded buffer. Later ties cannot displace earlier rows.
    // Once a page crosses the prefix, build the full order for subsequent pages.
    const bounded =
      fields.length > 0 &&
      !ordered &&
      input.length >= 4 * block &&
      offset + pageSize <= prefix;
    let rows: T[] = [];
    function trimPrefix() {
      rows.sort(compare);
      rows.length = Math.min(rows.length, prefix);
      signal.throwIfAborted();
    }
    let total = 0;
    let deadline = performance.now() + 6;
    for (let i = 0; i < input.length; i++) {
      if (matches(input[i])) {
        if (bounded) {
          if (rows.length < prefix || compare(input[i], rows[prefix - 1]) < 0) {
            rows.push(input[i]);
            if (rows.length === prefix || rows.length === block) trimPrefix();
          }
        } else if (fields.length || (total >= offset && rows.length < pageSize))
          rows.push(input[i]);
        total++;
      }
      if (
        (i + 1) % block === 0 &&
        (i + 1 === block || performance.now() >= deadline)
      ) {
        // A short prefix scan may finish before a second checkpoint. Give
        // cancellations queued by the first comparisons a timer turn.
        await pause(signal, bounded && i + 1 === block);
        deadline = performance.now() + 6;
      }
    }
    if (fields.length) {
      if (bounded) trimPrefix();
      else if (!ordered) rows = await sortRows(rows, compare, signal);
      signal.throwIfAborted();
      if (snapshot && request === latest) cache = { ...snapshot, rows, total };
      return page(rows, total);
    }
    signal.throwIfAborted();
    return { rows, total };
  };
}
