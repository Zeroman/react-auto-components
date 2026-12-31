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
