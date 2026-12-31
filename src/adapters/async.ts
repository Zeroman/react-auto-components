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

// The heap stores source positions so equal keys retain their original order.
// Extend a private copy: a cancelled or concurrent read must not consume entries.
async function growPrefix<T extends object>(
  data: readonly T[],
  matches: (row: object) => boolean,
  compare: (a: T, b: T) => number,
  previous: { rows: T[]; total: number; remaining?: Uint32Array },
  end: number,
  signal: AbortSignal,
) {
  const { total, remaining } = previous;
  const heap = remaining?.slice() ?? new Uint32Array(total);
  const rows = remaining ? previous.rows.slice() : [];
  let size = heap.length;
  function less(a: number, b: number) {
    return (compare(data[a], data[b]) || a - b) < 0;
  }
  function sift(i: number, value: number) {
    while (2 * i + 1 < size) {
      let child = 2 * i + 1;
      if (child + 1 < size && less(heap[child + 1], heap[child])) child++;
      if (!less(heap[child], value)) break;
      heap[i] = heap[child];
      i = child;
    }
    heap[i] = value;
  }
  let deadline = performance.now() + 6;
  async function checkpoint() {
    await pause(signal);
    deadline = performance.now() + 6;
  }
  if (!remaining) {
    let count = 0;
    for (let i = 0; i < data.length; i++) {
      if (matches(data[i])) heap[count++] = i;
      if (i % block === 0 && performance.now() >= deadline) await checkpoint();
    }
    for (let i = Math.floor(size / 2) - 1; i >= 0; i--) {
      sift(i, heap[i]);
      if (i % block === 0 && performance.now() >= deadline) await checkpoint();
    }
  }
  const target = Math.max(end, 2 * previous.rows.length);
  while (rows.length < target) {
    rows.push(data[heap[0]]);
    sift(0, heap[--size]);
    if (rows.length % 128 === 0 && performance.now() >= deadline)
      await checkpoint();
  }
  signal.throwIfAborted();
  return { rows, remaining: heap.subarray(0, size) };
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
    | {
        filter: QueryNode;
        sort: TableSort[];
        rows: T[];
        total: number;
        remaining?: Uint32Array;
      }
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
    const same =
      previous && remember && equal(previous.filter, filter)
        ? previous
        : undefined;
    const end = offset + pageSize;
    if (
      same &&
      (same.rows.length === same.total ||
        end <= same.rows.length ||
        offset >= same.total)
    )
      return page(same.rows, same.total);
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
    // Deep jumps and smaller results favor the full merge sort.
    if (same && same.total >= 64 * block && end <= same.total / 8) {
      const expanded = await growPrefix(
        data,
        matches,
        compare,
        same,
        end,
        signal,
      );
      signal.throwIfAborted();
      if (request === latest) cache = { ...same, ...expanded };
      return page(expanded.rows, same.total);
    }
    // Stable sort a bounded buffer. Later ties cannot displace earlier rows.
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
