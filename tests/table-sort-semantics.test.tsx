import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AutoTable, emptyQuery, type TableSort } from "../src";

type Row = { id: string; value: string | number | Date | null; rank: number };
const options = {
  id: "sort-semantics",
  rowKey: "id",
  virtual: false,
  persistence: false,
} as const;
const primary = { id: "value", desc: false };
const secondary = { id: "rank", desc: false };
const query = (sort: TableSort[]) => ({
  sort,
  filter: emptyQuery,
  pageIndex: 0,
  pageSize: 50,
});
function ids() {
  return Array.from(
    document.querySelectorAll<HTMLElement>("tr[data-row-id]"),
    (row) => row.dataset.rowId,
  );
}
function sorted(
  values: Row["value"][],
  sort: TableSort[] = [primary],
  compare?: (a: Row, b: Row) => number,
) {
  const data = values.map((value, i) => ({ id: String(i), value, rank: -i }));
  render(
    <AutoTable<Row>
      {...options}
      data={data}
      columns={[
        { key: "value", sort: compare, format: (v) => String(v) },
        { key: "rank" },
      ]}
      query={query(sort)}
    />,
  );
  return ids();
}

test("plain text ignores case and preserves input order for ties", () => {
  expect(sorted(["Beta", "alpha", "ALPHA", "beta"])).toEqual([
    "1",
    "2",
    "0",
    "3",
  ]);
});
test("numeric chunks use natural ascending order", () => {
  expect(sorted(["item10", "item2", "item1"])).toEqual(["2", "1", "0"]);
});
test("descending numeric chunks retain stable equal keys", () => {
  expect(
    sorted(["item2", "ITEM2", "item10"], [{ ...primary, desc: true }]),
  ).toEqual(["2", "0", "1"]);
});
test("equal text groups defer to the next sort column", () => {
  expect(sorted(["a", "B", "A", "b"], [primary, secondary])).toEqual([
    "2",
    "0",
    "3",
    "1",
  ]);
});
test("distinct Date objects at the same instant are stable", () => {
  expect(sorted([new Date(5), new Date(5), new Date(1)])).toEqual([
    "2",
    "0",
    "1",
  ]);
});
test("numbers keep numeric order including negatives and fractions", () => {
  expect(sorted([2, 10, -10, -2, 0.5])).toEqual(["2", "3", "4", "0", "1"]);
});
test("custom row comparator wins over automatic detection", () => {
  expect(
    sorted(["item1", "item2", "item10"], [primary], (a, b) => a.rank - b.rank),
  ).toEqual(["2", "1", "0"]);
});
test("remote row order remains authoritative", async () => {
  const dataSource = vi.fn(async () => ({
    rows: [
      { id: "x", value: "item10", rank: 0 },
      { id: "y", value: "item2", rank: 1 },
    ],
    total: 2,
  }));
  const compare = vi.fn(() => 0);
  render(
    <AutoTable<Row>
      {...options}
      dataSource={dataSource}
      columns={[{ key: "value", sort: compare }]}
      query={query([primary])}
    />,
  );
  await screen.findByText("item10");
  expect(ids()).toEqual(["x", "y"]);
  expect(compare).not.toHaveBeenCalled();
});

test("late numeric chunks sort naturally even after ten plain strings", () => {
  const values = [...Array<string>(10).fill("a"), "item10", "item2"];
  expect(sorted(values).slice(-2)).toEqual(["11", "10"]);
});

test("numeric chunks beyond safe integer precision remain distinct", () => {
  expect(sorted(["ID9007199254740993", "ID9007199254740992"])).toEqual([
    "1",
    "0",
  ]);
});

test("leading nulls do not change the order of subsequent numbered labels", () => {
  const values = [...Array<null>(10).fill(null), "item10", "item2"];
  expect(sorted(values).filter((id) => Number(id) >= 10)).toEqual(["11", "10"]);
});

test("accent differences survive case folding", () => {
  expect(sorted(["é", "E", "e"])).toEqual(["1", "2", "0"]);
});

test("null, NaN and invalid dates form a stable empty group", () => {
  expect(sorted([null, NaN, 2, new Date(NaN), 1])).toEqual([
    "4",
    "2",
    "0",
    "1",
    "3",
  ]);
});

// Check the same mixed column with each value leading, in both directions.
const ascending = [-5, 0, new Date(7), 12, "2", "10", "item2", "item10", null];
test.each(ascending.map((_, start) => start))(
  "mixed order is independent of rotation %i",
  (start) => {
    const values = [...ascending.slice(start), ...ascending.slice(0, start)];
    if (start % 2) values.reverse();
    const result = sorted(values, [{ ...primary, desc: !!(start % 2) }]);
    expect(result.map((id) => values[Number(id)])).toEqual(
      start % 2 ? [...ascending].reverse() : ascending,
    );
  },
);
