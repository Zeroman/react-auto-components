import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import {
  AutoTable,
  createAsyncDataSource,
  compileQuery,
  emptyQuery,
} from "../dist/index.js";
import { defaultSort } from "../src/components/AutoTable/features";

let rows;
const filter = {
  kind: "condition",
  field: "group",
  operator: "in",
  value: [0],
};
function median(run) {
  const times = Array.from({ length: 5 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  });
  return Math.round(times.sort((a, b) => a - b)[2] * 10) / 10;
}
export function prepare(n) {
  rows = Array.from({ length: n }, (_, id) => ({
    id,
    group: id % 100,
    name: "Item " + ((id * 7919) % n),
  }));
  const filterMs = median(() => {
    if (rows.filter(compileQuery(filter)).length !== n / 100)
      throw Error("filter");
  });
  const sortMs = median(() => {
    const names = rows.map((r) => r.name).sort(defaultSort.sort);
    if (names[0] !== "Item 0" || names.at(-1) !== "Item " + (n - 1))
      throw Error("sort");
  });
  return { filterMs, sortMs };
}
export async function render() {
  // Bound row-model memory and stay below Chromium's scroll-height limit.
  const selective = rows.length > 100000;
  const matches = selective ? rows.length / 100 : rows.length;
  const root = createRoot(document.getElementById("root"));
  const start = performance.now();
  flushSync(() =>
    root.render(
      <AutoTable
        id="bench"
        data={rows}
        rowKey="id"
        columns={["id", "name", "group"].map((key) => ({ key }))}
        pagination={false}
        persistence={false}
        virtual
        height={440}
        query={{
          filter: selective ? filter : emptyQuery,
          sort: [],
          pageIndex: 0,
          pageSize: 50,
        }}
      />,
    ),
  );
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
  await frame();
  await frame();
  const scroll = document.querySelector(".auto-table-scroll");
  const ready = performance.now();
  scroll.scrollTop = scroll.scrollHeight;
  const last = rows.length - (selective ? 100 : 1);
  while (!document.querySelector(`tr[data-row-id="${last}"]`)) {
    if (performance.now() - ready > 3000) throw Error("Last row unreachable");
    await frame();
  }
  const domRows = document.querySelectorAll("tr[data-row-id]").length;
  if (domRows >= matches) throw Error("Virtualization disabled");
  return {
    matches,
    mountMs: Math.round(ready - start),
    jumpMs: Math.round(performance.now() - ready),
    domRows,
  };
}

export async function asyncPage() {
  const load = createAsyncDataSource(rows);
  // Keep the source alive for the post-query heap sample.
  window.benchmarkSource = load;
  const start = performance.now();
  let last = start,
    gap = 0;
  function sample() {
    const now = performance.now();
    gap = Math.max(gap, now - last);
    last = now;
  }
  const timer = setInterval(sample, 5);
  try {
    const result = await load(
      {
        filter: emptyQuery,
        sort: [{ id: "name", desc: false }],
        pageIndex: 0,
        pageSize: 50,
      },
      new AbortController(),
    );
    sample();
    if (
      result.total !== rows.length ||
      result.rows.length !== 50 ||
      result.rows.some((row, i) => row.name !== "Item " + i)
    )
      throw Error("async page");
    clearInterval(timer);
    const asyncPageMs = Math.round(last - start);
    const nextStart = performance.now();
    const next = await load(
      {
        filter: structuredClone(emptyQuery),
        sort: [{ id: "name", desc: false }],
        pageIndex: 1,
        pageSize: 50,
      },
      new AbortController(),
    );
    const nextPageMs = +(performance.now() - nextStart).toFixed(2);
    if (
      next.total !== rows.length ||
      next.rows.length !== 50 ||
      next.rows.some((row, i) => row.name !== "Item " + (50 + i))
    )
      throw Error("next page");
    return {
      asyncPageMs,
      nextPageMs,
      maxTickGapMs: Math.round(gap),
    };
  } finally {
    clearInterval(timer);
  }
}

export async function deepPage(pageIndex = 10) {
  const start = performance.now();
  const result = await window.benchmarkSource(
    {
      filter: emptyQuery,
      sort: [{ id: "name", desc: false }],
      pageIndex,
      pageSize: 50,
    },
    new AbortController(),
  );
  if (
    result.total !== rows.length ||
    result.rows.length !== 50 ||
    result.rows.some((row, i) => row.name !== "Item " + (pageIndex * 50 + i))
  )
    throw Error("deep page");
  return +(performance.now() - start).toFixed(2);
}

export async function scrollPages() {
  const start = performance.now();
  let maxPageMs = 0;
  for (let page = 11; page < 100; page++)
    maxPageMs = Math.max(maxPageMs, await deepPage(page));
  return { pages12to100Ms: Math.round(performance.now() - start), maxPageMs };
}
