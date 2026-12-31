import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { AutoTable, emptyQuery, type TableQuery } from "../src";

const expectedRows = {
  zero: "a",
  "negative-zero": "b",
  one: "c",
  descending: "cba",
  clear: "abc",
};
type Intent = keyof typeof expectedRows;
type Action = Intent | "invalid" | "accept" | "rebuild" | "reset";
const actions: Action[] = [
  ...(Object.keys(expectedRows) as Intent[]),
  "invalid",
  "accept",
  "rebuild",
  "reset",
];
const rows = [
  { id: "a", n: 0 },
  { id: "b", n: -0 },
  { id: "c", n: 1 },
];
const initial: TableQuery = {
  pageIndex: 0,
  pageSize: 10,
  sort: [],
  filter: emptyQuery,
};

beforeEach(() => {
  vi.stubGlobal("__racPageId", "explore");
});
afterEach(() => vi.unstubAllGlobals());

// The model tracks intent independently of the query objects the host receives.
function replay(trace: readonly Action[]) {
  let proposed: TableQuery | undefined;
  let calls = 0;
  const table = (query: TableQuery) => (
    <AutoTable
      id="explore"
      rowKey="id"
      data={rows}
      columns={[{ key: "id" }, { key: "n", type: "number" }]}
      query={query}
      virtual={false}
      persistence={false}
      onQueryChange={(next) => {
        proposed = next;
        calls++;
      }}
    />
  );
  const view = render(table(initial));
  const root = view.getByTestId("rac-table-explore");
  function send(action: string, payload: object) {
    const detail = {
      keys: ["id", "n"],
      ...payload,
      result: undefined as
        { receipt?: string; outcome?: string; supported?: boolean } | undefined,
    };
    act(() => {
      root.dispatchEvent(new CustomEvent("rac:table-" + action, { detail }));
    });
    return detail.result;
  }
  let active: Intent = "clear",
    pending: Intent = "clear";
  let latest: string | undefined, old: string | undefined;
  try {
    for (const action of trace) {
      const before = calls;
      if (action === "reset") {
        active = "clear";
        view.rerender(table(initial));
      } else if (action === "accept" || action === "rebuild") {
        if (proposed) {
          const { filter, sort } = proposed;
          active = pending;
          // A controlled parent can recreate the same fields in another order.
          view.rerender(
            table(
              action === "accept"
                ? proposed
                : {
                    ...proposed,
                    filter:
                      filter.kind === "condition"
                        ? {
                            value: filter.value,
                            operator: filter.operator,
                            field: filter.field,
                            kind: filter.kind,
                          }
                        : filter,
                    sort: sort.map(({ id, desc }) => ({ desc, id })),
                  },
            ),
          );
        }
      } else if (action === "invalid") {
        const bad = send("apply", {
          candidate: { sort: [{ id: "missing", desc: true }] },
        });
        if (bad?.supported !== false) return "invalid accepted";
      } else {
        const candidate =
          action === "clear"
            ? { sort: [] }
            : action === "descending"
              ? { sort: [{ id: "id", desc: true }] }
              : {
                  filter: {
                    kind: "condition",
                    field: "n",
                    operator: "eq",
                    value: action === "one" ? 1 : action === "zero" ? 0 : -0,
                  },
                };
        const result = send("apply", { candidate });
        if (
          !result?.receipt ||
          result.outcome !== "proposed" ||
          calls !== before + 1
        )
          return "proposal";
        old = latest;
        latest = result.receipt;
        pending = action;
      }
      const expected = expectedRows[active];
      const actual = Array.from(
        root.querySelectorAll<HTMLElement>("tr[data-row-id]"),
        (row) => row.dataset.rowId,
      ).join("");
      if (actual !== expected) return "rendered rows";
      if (old && send("verify", { receipt: old })?.outcome !== "stale")
        return "obsolete receipt";
      if (latest) {
        const outcome = send("verify", { receipt: latest })?.outcome;
        if (outcome !== (pending === active ? "ready" : "not-applied"))
          return pending === active ? "false rejection" : "false acceptance";
      }
      if (calls !== before + Number(Object.hasOwn(expectedRows, action)))
        return "callback count";
    }
  } finally {
    view.unmount();
  }
}

// Delete chunks, then individual steps, retaining the original failure category.
function shrink(trace: Action[], failure: string) {
  let reduced = trace;
  for (
    let size = Math.ceil(trace.length / 2);
    size >= 1;
    size = Math.floor(size / 2)
  ) {
    for (let i = 0; i < reduced.length;) {
      const trial = reduced.slice(0, i).concat(reduced.slice(i + size));
      if (replay(trial) === failure) {
        reduced = trial;
        i = 0;
      } else i += size;
    }
  }
  return reduced;
}

function explore(seed: number) {
  let n = seed;
  const trace = Array.from({ length: 24 }, () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return actions[Math.floor((n / 2 ** 32) * actions.length)];
  });
  const failure = replay(trace);
  if (failure) {
    const reduced = shrink(trace, failure);
    throw new Error(
      `seed ${seed}: ${failure}, ${trace.length} -> ${reduced.length}\ntest("${failure} (seed ${seed})", () => expect(replay(${JSON.stringify(reduced)})).toBeUndefined());`,
    );
  }
}

// RAC_SEEDS=10,11,12 pnpm exec vitest run tests/table-query-exploration.test.tsx
const seeds = process.env.RAC_SEEDS?.split(",").map((value) =>
  /^\d+$/.test(value) ? Number(value) : NaN,
) ?? [1, 42, 12345, 98765];
if (
  seeds.some((seed) => !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff)
)
  throw new Error(
    "RAC_SEEDS expects comma-separated unsigned 32-bit integers.",
  );
test.each(seeds)("table query exploration seed %i", explore);

test("rebuilding a controlled filter preserves the receipt (seed 1)", () =>
  expect(replay(["one", "rebuild"])).toBeUndefined());
test("sorting is independent of property order", () =>
  expect(replay(["descending", "rebuild"])).toBeUndefined());
test("an unaccepted signed zero change keeps the receipt pending (seed 14)", () =>
  expect(replay(["negative-zero", "accept", "zero"])).toBeUndefined());

test("a remote source receives both signs of zero", async () => {
  const values: unknown[] = [];
  const source = async ({ filter }: TableQuery) => {
    if (filter.kind === "condition") values.push(filter.value);
    return { rows: [], total: 0 };
  };
  const table = (value: number) => (
    <AutoTable<{ id: string; n: number }>
      id="remote-zero"
      rowKey="id"
      columns={[{ key: "n" }]}
      dataSource={source}
      persistence={false}
      query={{
        ...initial,
        filter: { kind: "condition", field: "n", operator: "eq", value },
      }}
    />
  );
  const view = render(table(-0));
  await waitFor(() => expect(values).toEqual([-0]));
  view.rerender(table(0));
  await waitFor(() => expect(values).toEqual([-0, 0]));
});
