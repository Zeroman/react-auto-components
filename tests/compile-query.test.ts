import { expect, test } from "vitest";
import { compileQuery, matchesQuery, type QueryNode } from "../src/core/query";
import { matchOperators } from "../src/core/types";

test("compiled membership preserves Object.is, null handling, holes and case folding", () => {
  const date = new Date(0);
  const values = [
    0,
    -0,
    NaN,
    null,
    undefined,
    "",
    false,
    "Ab",
    "ab",
    date,
    new Date(0),
  ];
  const rows = [...values.map((x) => ({ x })), {}];
  for (const operator of ["in", "notIn"] as const)
    for (const ignoreCase of [true, false])
      for (const value of [
        ...values.map((v) => [v]),
        [],
        Array(2),
        values,
        42,
      ]) {
        const q: QueryNode = {
          kind: "condition",
          field: "x",
          operator,
          ignoreCase,
          value,
        };
        expect(rows.filter(compileQuery(q))).toEqual(
          rows.filter((row) => matchesQuery(row, q)),
        );
      }
});

test("generated nested predicates agree with the interpreter", () => {
  let seed = 42;
  function pick<T>(items: readonly T[]): T {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return items[Math.floor((seed / 2 ** 32) * items.length)];
  }
  const scalar = () =>
    pick([null, undefined, -0, 0, 1, 2, "", "A", "a", "Apple", false, true]);
  const tree = (depth: number): QueryNode => {
    if (depth && pick([true, true, false]))
      return {
        kind: "group",
        operator: pick(["and", "or"] as const),
        children: Array.from({ length: pick([0, 1, 2, 3]) }, () =>
          tree(depth - 1),
        ),
      };
    const operator = pick(matchOperators);
    return {
      kind: "condition",
      field: pick(["x", "y"]),
      operator,
      ignoreCase: pick([true, false]),
      value:
        operator === "between"
          ? [scalar(), scalar()]
          : operator === "in" || operator === "notIn"
            ? Array.from({ length: 8 }, scalar)
            : scalar(),
    };
  };
  const rows = Array.from({ length: 64 }, () => ({ x: scalar(), y: scalar() }));
  for (let i = 0; i < 500; i++) {
    const q = tree(4);
    expect(rows.map(compileQuery(q)), "tree " + i).toEqual(
      rows.map((row) => matchesQuery(row, q)),
    );
  }
});
