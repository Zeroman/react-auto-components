import { afterEach, expect, test, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AutoTable, createRestDataSource, emptyQuery } from "../src";

afterEach(() => vi.unstubAllGlobals());

function state() {
  const detail: { keys: string[]; state?: unknown } = {
    keys: ["name", "age", "private"],
  };
  screen
    .getByTestId("rac-table-inspect")
    .dispatchEvent(new CustomEvent("rac:table-state", { detail }));
  return detail.state;
}

test("inspection requires an agent page and omits hidden fields, values and host objects", () => {
  render(
    <AutoTable
      id="inspect"
      data={[{ id: 1, name: "secret", private: "internal" }]}
      rowKey="id"
      columns={[{ key: "name" }, { key: "private", hidden: true }]}
      persistence={false}
      query={{
        pageIndex: 0,
        pageSize: 10,
        sort: [{ id: "private", desc: true }],
        filter: {
          kind: "group",
          operator: "and",
          children: [
            {
              kind: "condition",
              field: "name",
              operator: "eq",
              value: "secret",
            },
            {
              kind: "condition",
              field: "private",
              operator: "eq",
              value: "internal",
            },
          ],
        },
      }}
    />,
  );
  expect(state()).toBeUndefined();
  vi.stubGlobal("__racPageId", "test-page");
  const result = state();
  expect(result).toMatchObject({
    source: "local",
    controlled: true,
    columns: [{ key: "name", type: "text" }],
    partial: true,
    sort: [],
    filter: { children: [{ field: "name", operator: "eq" }] },
  });
  expect(JSON.stringify(result)).not.toMatch(/private|internal|secret|"value"/);
});

test("REST state reports the active query and a separate rejected proposal", async () => {
  vi.stubGlobal("__racPageId", "test-page");
  const fetch = vi.fn(async () =>
    Response.json({ rows: [{ id: 1, name: "Alice" }], total: 1 }),
  );
  const source = createRestDataSource<{ id: number; name: string }>({
    url: "/users",
    allowedFields: ["id"],
    fetch,
  });
  render(
    <AutoTable
      id="inspect"
      dataSource={source}
      rowKey="id"
      columns={[{ key: "name", label: "Name" }]}
      persistence={false}
      virtual={false}
    />,
  );
  await screen.findByText("Alice");
  const calls = fetch.mock.calls.length;
  const u = userEvent.setup();
  await u.click(screen.getByRole("button", { name: "Sort Name" }));
  expect(state()).toMatchObject({
    source: "remote",
    capabilities: { preflight: true, logicalOperators: ["and"], sort: "multi" },
    columns: [{ key: "name", operators: ["eq"] }],
    filter: emptyQuery,
    sort: [],
    rejectionCode: "RAC-QUERY-FIELD",
  });
  await u.click(screen.getByRole("button", { name: "Dismiss message" }));
  expect(state()).toMatchObject({ rejectionCode: undefined });
  expect(fetch).toHaveBeenCalledTimes(calls);
});

function explain(candidate: unknown) {
  const detail: { keys: string[]; candidate: unknown; result?: unknown } = {
    keys: ["name", "private"],
    candidate,
  };
  screen
    .getByTestId("rac-table-inspect")
    .dispatchEvent(new CustomEvent("rac:table-explain", { detail }));
  return detail.result;
}

test("explain checks a standalone proposal without leaking mapped keys or changing the table", async () => {
  vi.stubGlobal("__racPageId", "test-page");
  const fetch = vi.fn(async () =>
    Response.json({ rows: [{ id: 1, name: "Alice", private: 1 }], total: 1 }),
  );
  const headers = vi.fn(() => ({}));
  const onQueryChange = vi.fn();
  const source = createRestDataSource<{
    id: number;
    name: string;
    private: number;
  }>({
    url: "/users",
    fieldMap: { name: "internal_name" },
    fetch,
    headers,
  });
  render(
    <AutoTable
      id="inspect"
      dataSource={source}
      rowKey="id"
      columns={[{ key: "name" }, { key: "private", hidden: true }]}
      onQueryChange={onQueryChange}
      persistence={false}
      virtual={false}
    />,
  );
  await screen.findByText("Alice");
  const before = state();
  const calls = headers.mock.calls.length;
  const eq = {
    kind: "condition",
    field: "name",
    operator: "eq",
    value: "secret",
  };
  expect(explain({ filter: eq })).toMatchObject({
    supported: true,
    checked: "rest",
  });
  const result = explain({
    filter: { kind: "group", operator: "and", children: [eq, eq] },
  });
  expect(result).toMatchObject({
    supported: false,
    code: "RAC-QUERY-UNSUPPORTED",
    fix: expect.stringContaining("Merge duplicate"),
  });
  expect(JSON.stringify(result)).not.toMatch(/secret|internal_name/);
  for (const bad of [
    { sort: [{ id: "private", desc: true }] },
    { filter: { ...eq, field: "private" } },
    { filter: { ...eq, ignoreCase: "false" } },
    { filter: { ...eq, value: "" } },
    { filter: { kind: "group", operator: "or", children: [] } },
    { filter: { kind: "group", operator: "and", children: Array(300).fill(eq) } },
    { sort: null },
    { filter: null },
    { pageSize: 1 },
    {},
  ]) {
    expect(explain(bad)).toMatchObject({ supported: false });
  }
  expect(state()).toEqual(before);
  expect(headers).toHaveBeenCalledTimes(calls);
  expect(fetch).toHaveBeenCalledTimes(calls);
  expect(onQueryChange).not.toHaveBeenCalled();
});
