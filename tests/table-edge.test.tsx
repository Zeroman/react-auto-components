import { test, expect, vi } from "vitest";
import { render, screen, waitFor, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AutoTable } from "../src/components/AutoTable";
import {
  reconcileSettings,
  initialSettings,
} from "../src/components/AutoTable/settings";
import type { TableQuery } from "../src/components/AutoTable/types";

test("remote multi-sort forwards priority and directions without reordering server rows", async () => {
  const u = userEvent.setup();
  const source = vi.fn(async (_query: TableQuery) => ({
    rows: [
      { id: "b", owner: "Z", budget: 10 },
      { id: "a", owner: "A", budget: 20 },
    ],
    total: 4,
  }));
  const { container } = render(
    <AutoTable
      id="remote-multi-sort"
      dataSource={source}
      rowKey="id"
      columns={[
        { key: "owner", label: "Owner" },
        { key: "budget", label: "Budget" },
      ]}
      pageSize={2}
      virtual={false}
    />,
  );
  await screen.findByText("Z");
  await u.click(screen.getByRole("button", { name: "Sort Owner" }));
  await u.keyboard("{Shift>}");
  await u.click(screen.getByRole("button", { name: "Sort Budget" }));
  await u.click(screen.getByRole("button", { name: "Sort Budget" }));
  await u.keyboard("{/Shift}");
  const expectedSort = [
    { id: "owner", desc: false },
    { id: "budget", desc: true },
  ];
  await waitFor(() =>
    expect(source.mock.lastCall?.[0]).toMatchObject({
      sort: expectedSort,
      pageIndex: 0,
      pageSize: 2,
    }),
  );
  await u.click(screen.getByRole("button", { name: "Next page" }));
  await waitFor(() =>
    expect(source.mock.lastCall?.[0]).toMatchObject({
      sort: expectedSort,
      pageIndex: 1,
      pageSize: 2,
    }),
  );
  expect(
    Array.from(container.querySelectorAll("tbody tr[data-row-id]"), (row) =>
      row.getAttribute("data-row-id"),
    ),
  ).toEqual(["b", "a"]);
  await u.click(screen.getByRole("button", { name: "Budget ↓ ×" }));
  await waitFor(() =>
    expect(source.mock.lastCall?.[0]).toMatchObject({
      sort: [{ id: "owner", desc: false }],
      pageIndex: 0,
    }),
  );
});
test("malformed persisted filter is discarded", () => {
  const s = initialSettings(["name"]);
  (s.filter.presets[0] as { value: unknown }).value = {
    kind: "group",
    children: null,
  };
  expect(() => reconcileSettings(s, ["name"], {})).not.toThrow();
  expect(reconcileSettings(s, ["name"], {}).filter.presets[0].value).toEqual({
    kind: "group",
    operator: "and",
    children: [],
  });
});
test("remote selected rows survive page changes", async () => {
  const u = userEvent.setup();
  const source = vi.fn(async (q: { pageIndex: number }) => ({
    rows: [{ id: String(q.pageIndex + 1), name: `row-${q.pageIndex + 1}` }],
    total: 2,
  }));
  render(
    <AutoTable
      id="remote-select"
      dataSource={source}
      rowKey="id"
      columns={[{ key: "name" }]}
      pageSize={1}
      virtual={false}
    />,
  );
  await screen.findByText("row-1");
  await u.click(screen.getByLabelText("Select row 1"));
  await u.click(screen.getByLabelText("Next page"));
  await screen.findByText("row-2");
  expect(screen.getByText("1 selected")).toBeVisible();
});
test("stale requests cannot replace current page", async () => {
  const resolve: ((v: {
    rows: { id: string; name: string }[];
    total: number;
  }) => void)[] = [];
  const source = vi.fn(
    () =>
      new Promise<{ rows: { id: string; name: string }[]; total: number }>(
        (r) => resolve.push(r),
      ),
  );
  const props = {
    id: "race",
    dataSource: source,
    rowKey: "id" as const,
    columns: [{ key: "name" as const }],
    virtual: false,
  };
  const { rerender } = render(
    <AutoTable
      {...props}
      query={{
        pageIndex: 0,
        pageSize: 1,
        sort: [],
        filter: { kind: "group", operator: "and", children: [] },
      }}
    />,
  );
  await waitFor(() => expect(resolve.length).toBe(1));
  rerender(
    <AutoTable
      {...props}
      query={{
        pageIndex: 1,
        pageSize: 1,
        sort: [],
        filter: { kind: "group", operator: "and", children: [] },
      }}
    />,
  );
  await waitFor(() => expect(resolve.length).toBe(2));
  await act(async () =>
    resolve[1]({ rows: [{ id: "2", name: "new" }], total: 2 }),
  );
  await act(async () =>
    resolve[0]({ rows: [{ id: "1", name: "old" }], total: 2 }),
  );
  expect(screen.getByText("new")).toBeVisible();
  expect(screen.queryByText("old")).not.toBeInTheDocument();
});

test("controlled settings notify the parent with the chosen sort", async () => {
  const u = userEvent.setup(),
    change = vi.fn();
  render(
    <AutoTable
      id="controlled-settings"
      data={[{ id: "1", name: "a" }]}
      rowKey="id"
      columns={[{ key: "name", label: "Name" }]}
      virtual={false}
      query={{
        pageIndex: 0,
        pageSize: 10,
        sort: [],
        filter: { kind: "group", operator: "and", children: [] },
      }}
      onQueryChange={change}
    />,
  );
  await u.click(screen.getByText("Settings"));
  await u.click(screen.getByRole("button", { name: /^Sort$/ }));
  await u.click(screen.getByText("Add sort"));
  await u.click(screen.getByText("OK"));
  await waitFor(() =>
    expect(change).toHaveBeenCalledWith(
      expect.objectContaining({
        pageIndex: 0,
        sort: [{ id: "name", desc: false }],
      }),
    ),
  );
});

test("removing the last row on the last page clamps pagination", async () => {
  const u = userEvent.setup();
  const props = {
    id: "last-page",
    rowKey: "id" as const,
    columns: [{ key: "name" as const }],
    virtual: false,
    pageSize: 1,
  };
  const { rerender } = render(
    <AutoTable
      {...props}
      data={[
        { id: "1", name: "first" },
        { id: "2", name: "last" },
      ]}
    />,
  );
  await u.click(screen.getByLabelText("Next page"));
  expect(screen.getByText("last")).toBeVisible();
  rerender(<AutoTable {...props} data={[{ id: "1", name: "first" }]} />);
  await waitFor(() => expect(screen.getByText("first")).toBeVisible());
  expect(screen.getByText("Page 1 / 1")).toBeVisible();
});

test("local numeric summaries use the column format", () => {
  render(
    <AutoTable
      id="formatted-summary"
      rowKey="id"
      data={[
        { id: "1", amount: 1200 },
        { id: "2", amount: 800 },
      ]}
      columns={[
        {
          key: "amount",
          summary: true,
          format: (value) => `¥ ${value}`,
        },
      ]}
    />,
  );
  expect(screen.getByText("¥ 2000")).toBeVisible();
});

test("remote filtered summaries require explicit aggregate values", async () => {
  const props = {
    id: "remote-summary",
    rowKey: "id" as const,
    columns: [{ key: "amount" as const, summary: true }],
    dataSource: async () => ({ rows: [{ id: "1", amount: 5 }], total: 10 }),
    virtual: false,
    summaryScope: "filtered" as const,
  };
  const { container, rerender } = render(<AutoTable {...props} />);
  await screen.findByText("10 records");
  expect(container.querySelector("tfoot")).toHaveTextContent("—");
  expect(container.querySelector("tfoot")).not.toHaveTextContent("5");
  rerender(<AutoTable {...props} summaryValues={{ amount: 50 }} />);
  expect(container.querySelector("tfoot")).toHaveTextContent("50");
});

test("selection defers indexing filtered-out subtrees and reuses the index", async () => {
  const user = userEvent.setup();
  const hidden = { id: "hidden" };
  const getChildren = vi.fn((_row: typeof hidden) => undefined);
  render(
    <AutoTable
      id="lazy-index"
      data={[hidden, { id: "visible" }]}
      columns={[{ key: "id" }]}
      rowKey="id"
      getChildren={getChildren}
      virtual={false}
      persistence={false}
      selection
      query={{
        filter: {
          kind: "condition",
          field: "id",
          operator: "in",
          value: ["visible"],
        },
        sort: [],
        pageIndex: 0,
        pageSize: 10,
      }}
    />,
  );
  expect(screen.getByText("visible")).toBeTruthy();
  expect(getChildren).not.toHaveBeenCalledWith(hidden);
  const checkbox = screen.getByLabelText("Select row visible");
  await user.click(checkbox);
  expect(screen.getByText("1 selected")).toBeVisible();
  getChildren.mockClear();
  await user.click(checkbox);
  await user.click(checkbox);
  expect(screen.getByText("1 selected")).toBeVisible();
  expect(getChildren).not.toHaveBeenCalledWith(hidden);
});
