import { expect, test, vi } from "vitest";
import { createAsyncDataSource, emptyQuery, type TableQuery } from "../src";

const query: TableQuery = {
  pageIndex: 0,
  pageSize: 10,
  filter: emptyQuery,
  sort: [{ id: "name", desc: false }],
};
const context = () => new AbortController();

test("async pages filter before stable multi-sort and preserve original rows", async () => {
  const rows = Array.from({ length: 5000 }, (_, i) => ({
    id: i,
    name: i % 3 ? "Item2" : "Item10",
    rank: i % 5,
  }));
  const load = createAsyncDataSource(rows);
  const result = await load(
    {
      ...query,
      pageIndex: 2,
      pageSize: 100,
      filter: {
        kind: "condition",
        field: "rank",
        operator: "in",
        value: [1, 3],
      },
      sort: [...query.sort, { id: "rank", desc: true }],
    },
    context(),
  );
  const expected = rows
    .filter((r) => r.rank === 1 || r.rank === 3)
    .sort((a, b) => a.name.length - b.name.length || b.rank - a.rank);
  expect(result.total).toBe(2000);
  result.rows.forEach((row, i) => expect(row).toBe(expected[i + 200]));
  expect(result.rows).toHaveLength(100);
  expect(rows.every((r, i) => r.id === i)).toBe(true);
});
test("natural mixed values, stable ties and custom comparator precedence", async () => {
  const rows = [null, "x10", "X2", "x2", new Date(5), true, NaN].map(
    (name, id) => ({ name, id }),
  );
  const load = createAsyncDataSource(rows);
  expect((await load(query, context())).rows.map((r) => r.id)).toEqual([
    5, 4, 2, 3, 1, 0, 6,
  ]);
  const custom = createAsyncDataSource(rows, [
    { key: "name", sort: (a, b) => b.id - a.id },
  ]);
  expect((await custom(query, context())).rows.map((r) => r.id)).toEqual([
    6, 5, 4, 3, 2, 1, 0,
  ]);
});
test("aborting one request leaves concurrent queries independent", async () => {
  const rows = Array.from({ length: 20000 }, (_, id) => ({
    id,
    name: 20000 - id,
  }));
  const controller = context();
  const compare = vi.fn(
    (a: (typeof rows)[number], b: (typeof rows)[number]) => a.name - b.name,
  );
  const load = createAsyncDataSource(rows, [{ key: "name", sort: compare }]);
  const stale = load(query, controller);
  const fresh = load({ ...query, sort: [] }, context());
  controller.abort();
  await expect(stale).rejects.toMatchObject({ name: "AbortError" });
  const count = compare.mock.calls.length;
  expect((await fresh).rows).toEqual(rows.slice(0, 10));
  expect(compare).toHaveBeenCalledTimes(count);
  await expect(load(query, controller)).rejects.toMatchObject({
    name: "AbortError",
  });
});

test("cancellation during comparison stops before the next run", async () => {
  const controller = context();
  const rows = Array.from({ length: 5000 }, (_, i) => ({ name: i }));
  let calls = 0;
  const load = createAsyncDataSource(rows, [
    {
      key: "name",
      sort: (a, b) => {
        if (++calls === 1) controller.abort();
        return a.name - b.name;
      },
    },
  ]);
  await expect(load(query, controller)).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(calls).toBeLessThan(rows.length);
});

test("an ordinary timer can cancel a running sort", async () => {
  const rows = Array.from({ length: 50000 }, (_, i) => ({
    name: (i * 7919) % 50000,
  }));
  const controller = context();
  let scheduled = false;
  const load = createAsyncDataSource(rows, [
    {
      key: "name",
      sort: (a, b) => {
        if (!scheduled) {
          scheduled = true;
          setTimeout(() => controller.abort(), 0);
        }
        return a.name - b.name;
      },
    },
  ]);
  await expect(load(query, controller)).rejects.toMatchObject({
    name: "AbortError",
  });
});

test("reuse sorted pages and refine a complete order without sorting again", async () => {
  const rows = Array.from({ length: 50 }, (_, id) => ({ id, name: 50 - id }));
  const sort = vi.fn(
    (a: (typeof rows)[number], b: (typeof rows)[number]) => a.name - b.name,
  );
  const load = createAsyncDataSource(rows, [{ key: "name", sort }]);
  const first = await load(query, context());
  first.rows.length = 0;
  sort.mockClear();
  const page = await load(
    { ...structuredClone(query), pageIndex: 1, pageSize: 5 },
    context(),
  );
  expect(page.rows.map((r) => r.name)).toEqual([6, 7, 8, 9, 10]);
  const narrowed = await load(
    {
      ...query,
      filter: { kind: "condition", field: "name", operator: "gt", value: 47 },
    },
    context(),
  );
  expect(narrowed.rows.map((r) => r.name)).toEqual([48, 49, 50]);
  expect(sort).not.toHaveBeenCalled();
  const reverse = await load(
    { ...query, sort: [{ id: "name", desc: true }] },
    context(),
  );
  expect(reverse.rows[0].name).toBe(50);
  expect(sort).toHaveBeenCalled();
});
test("filter snapshots distinguish signed zeros and reference values", async () => {
  const date = new Date(0);
  const load = createAsyncDataSource(
    [0, -0, date, new Date(0)].map((name, id) => ({ name, id })),
  );
  const filter = {
    kind: "condition" as const,
    field: "name",
    operator: "eq" as const,
    value: 0 as number | Date,
  };
  for (const [id, value] of [0, -0, date].entries()) {
    filter.value = value;
    expect(
      (await load({ ...query, filter }, context())).rows.map((r) => r.id),
    ).toEqual([id]);
  }
  filter.value = new Date(0);
  expect((await load({ ...query, filter }, context())).total).toBe(0);
});

test("late requests cannot evict the latest order, including a cache hit", async () => {
  const rows = Array.from({ length: 3000 }, (_, id) => ({ name: id }));
  const sort = vi.fn(
    (a: (typeof rows)[number], b: (typeof rows)[number]) => a.name - b.name,
  );
  const load = createAsyncDataSource(rows, [{ key: "name", sort }]);
  await load(query, context());
  const slow = load(
    { ...query, sort: [{ id: "name", desc: true }] },
    context(),
  );
  const hit = await load(query, context());
  expect(hit.rows[0].name).toBe(0);
  expect((await slow).rows[0].name).toBe(2999);
  sort.mockClear();
  expect((await load(query, context())).total).toBe(rows.length);
  expect(sort).not.toHaveBeenCalled();
  const aborted = context();
  aborted.abort();
  await expect(load(query, aborted)).rejects.toMatchObject({
    name: "AbortError",
  });
});

test("widening a partial result restores omitted rows with stable ties", async () => {
  const rows = [3, 1, 1, 2].map((name, id) => ({ name, id }));
  const load = createAsyncDataSource(rows);
  const value = [2];
  const filter = {
    kind: "condition" as const,
    field: "name",
    operator: "in" as const,
    value,
  };
  expect((await load({ ...query, filter }, context())).total).toBe(1);
  value.push(1);
  expect(
    (await load({ ...query, filter }, context())).rows.map((r) => r.id),
  ).toEqual([1, 2, 3]);
  expect((await load(query, context())).total).toBe(4);
  expect((await load({ ...query, sort: [] }, context())).rows).toEqual(rows);
});

test("bounded sorting skips losing candidates, preserves ties and expands once", async () => {
  const rows = Array.from({ length: 20000 }, (_, id) => ({
    id,
    name: (id * 7919) % 71,
  }));
  let calls = 0;
  const load = createAsyncDataSource(rows, [
    {
      key: "name",
      sort: (a, b) => {
        calls++;
        return a.name - b.name;
      },
    },
  ]);
  const expected = rows.slice().sort((a, b) => a.name - b.name);
  async function check(pageIndex: number, pageSize: number) {
    const result = await load({ ...query, pageIndex, pageSize }, context());
    expect(result.total).toBe(rows.length);
    expect(result.rows).toEqual(
      expected.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize),
    );
  }
  await check(0, 50);
  expect(calls).toBeLessThan(rows.length * 4);
  calls = 0;
  await check(1, 256);
  expect(calls).toBe(0);
  await check(10, 50);
  expect(calls).toBeGreaterThan(0);
  calls = 0;
  await check(199, 100);
  await check(200, 100);
  expect(calls).toBe(0);
});
test("a new filter never searches just the cached prefix", async () => {
  const rows = Array.from({ length: 10000 }, (_, id) => ({ id, name: id }));
  const load = createAsyncDataSource(rows);
  await load(query, context());
  const result = await load(
    {
      ...query,
      filter: { kind: "condition", field: "name", operator: "ge", value: 9998 },
    },
    context(),
  );
  expect(result).toEqual({ rows: rows.slice(-2), total: 2 });
});

test.each(["ascending", "descending", "ties", "shuffled"])(
  "prefix matches stable full order for %s data",
  async (shape) => {
    const rows = Array.from({ length: 8193 }, (_, id) => ({
      id,
      name:
        shape === "ascending"
          ? id
          : shape === "descending"
            ? -id
            : shape === "ties"
              ? 1
              : (id * 7919) % 89,
    }));
    const load = createAsyncDataSource(rows);
    for (const desc of [false, true]) {
      const expected = rows
        .slice()
        .sort((a, b) => (desc ? b.name - a.name : a.name - b.name));
      const result = await load(
        { ...query, pageSize: 512, sort: [{ id: "name", desc }] },
        context(),
      );
      expect(result.total).toBe(rows.length);
      expect(result.rows.map((r) => r.id)).toEqual(
        expected.slice(0, 512).map((r) => r.id),
      );
    }
  },
);

test("large filtered orders grow stably across page boundaries without rescanning", async () => {
  const rows = Array.from({ length: 100000 }, (_, id) => ({
    id,
    name: (id * 7919) % 89,
    group: id % 5,
  }));
  let calls = 0;
  const load = createAsyncDataSource(rows, [
    {
      key: "name",
      sort: (a, b) => {
        calls++;
        return a.name - b.name;
      },
    },
  ]);
  const q: TableQuery = {
    ...query,
    filter: { kind: "condition", field: "group", operator: "gt", value: 0 },
    sort: [
      { id: "name", desc: true },
      { id: "group", desc: false },
    ],
    pageSize: 50,
  };
  const expected = rows
    .filter((r) => r.group > 0)
    .sort((a, b) => b.name - a.name || a.group - b.group);
  async function check(pageIndex: number) {
    const page = await load({ ...q, pageIndex }, context());
    expect(page.total).toBe(expected.length);
    expect(page.rows).toEqual(
      expected.slice(pageIndex * 50, pageIndex * 50 + 50),
    );
  }
  await check(0);
  calls = 0;
  await check(10);
  expect(calls).toBeLessThan(expected.length * 4);
  calls = 0;
  await check(21);
  expect(calls).toBeLessThan(expected.length);
  await check(90);
  await check(2);
  await check(1599);
  await check(10);
});

test("aborting expansion leaves the heap intact for later pages", async () => {
  const rows = Array.from({ length: 65536 }, (_, id) => ({
    name: (id * 7919) % 65536,
  }));
  let cancel: AbortController | undefined;
  let calls = 0;
  const load = createAsyncDataSource(rows, [
    {
      key: "name",
      sort: (a, b) => {
        calls++;
        if (cancel && calls === 30) cancel.abort();
        return a.name - b.name;
      },
    },
  ]);
  const page = (pageIndex: number, controller = context()) =>
    load({ ...query, pageIndex, pageSize: 256 }, controller);
  await page(0);
  await page(2);
  cancel = context();
  calls = 0;
  await expect(page(4, cancel)).rejects.toMatchObject({ name: "AbortError" });
  cancel = undefined;
  calls = 0;
  const hit = await page(3);
  expect(calls).toBe(0);
  expect(hit.rows[0].name).toBe(768);
  const retry = await page(4);
  expect(retry.rows.map((r) => r.name)).toEqual(
    Array.from({ length: 256 }, (_, i) => 1024 + i),
  );
  expect(calls).toBeLessThan(rows.length);
});
