import { afterEach, expect, test, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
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
  expect(command("apply", { sort: [] })).toBeUndefined();
  vi.stubGlobal("__racPageId", "test-page");
  expect(command("apply", { sort: [] }).outcome).toBe("blocked");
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
    {
      filter: { kind: "group", operator: "and", children: Array(300).fill(eq) },
    },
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

function command(action: "apply" | "verify", input: unknown) {
  const detail = {
    keys: ["name"],
    [action === "apply" ? "candidate" : "receipt"]: input,
    result: undefined as { outcome: string; receipt?: string } | undefined,
  };
  act(() => {
    screen
      .getByTestId("rac-table-inspect")
      .dispatchEvent(new CustomEvent("rac:table-" + action, { detail }));
  });
  return detail.result!;
}

const proposal = {
  filter: { kind: "condition", field: "name", operator: "eq", value: "Alice" },
};

test("apply is validated once and verify observes controlled acceptance without replay", () => {
  vi.stubGlobal("__racPageId", "test-page");
  const change = vi.fn();
  const props = {
    id: "inspect",
    data: [{ name: "Alice" }, { name: "Bob" }],
    rowKey: "name" as const,
    virtual: false,
    persistence: false,
    onQueryChange: change,
  };
  const initial = { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery };
  const { rerender } = render(<AutoTable {...props} query={initial} />);
  expect(
    command("apply", { sort: [{ id: "private", desc: true }] }),
  ).toMatchObject({ supported: false });
  expect(change).not.toHaveBeenCalled();
  const result = command("apply", proposal);
  expect(result).toMatchObject({
    outcome: "proposed",
    receipt: expect.any(String),
  });
  expect(command("verify", result.receipt).outcome).toBe("not-applied");
  rerender(<AutoTable {...props} query={change.mock.calls[0][0]} />);
  expect(command("verify", result.receipt).outcome).toBe("ready");
  expect(screen.queryByText("Bob")).toBeNull();
  expect(change).toHaveBeenCalledTimes(1);
  expect(command("verify", "wrong").outcome).toBe("stale");
});

test("verify distinguishes a pending remote request from a failed one", async () => {
  vi.stubGlobal("__racPageId", "test-page");
  let reject!: (e: Error) => void;
  const pending = new Promise<{ rows: { name: string }[]; total: number }>(
    (_, fail) => {
      reject = fail;
    },
  );
  const source = vi
    .fn()
    .mockResolvedValueOnce({ rows: [{ name: "Bob" }], total: 1 })
    .mockReturnValue(pending);
  render(
    <AutoTable<{ name: string }>
      id="inspect"
      columns={[{ key: "name" }]}
      rowKey="name"
      dataSource={source}
      virtual={false}
      persistence={false}
    />,
  );
  await screen.findByText("Bob");
  const { receipt } = command("apply", proposal);
  expect(command("verify", receipt).outcome).toBe("loading");
  await waitFor(() => expect(source).toHaveBeenCalledTimes(2));
  reject(new Error("network failed"));
  await waitFor(() => expect(command("verify", receipt).outcome).toBe("error"));
  expect(source).toHaveBeenCalledTimes(2);
});

test("a throwing host callback yields an uncertain outcome and never retries", () => {
  vi.stubGlobal("__racPageId", "test-page");
  const change = vi.fn(() => {
    throw new Error("host failure");
  });
  render(
    <AutoTable
      id="inspect"
      rowKey="name"
      data={[{ name: "Bob" }]}
      columns={[{ key: "name" }]}
      virtual={false}
      persistence={false}
      query={{ pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery }}
      onQueryChange={change}
    />,
  );
  const result = command("apply", proposal);
  expect(result.outcome).toBe("unknown");
  expect(command("verify", result.receipt).outcome).toBe("not-applied");
  expect(change).toHaveBeenCalledTimes(1);
});
