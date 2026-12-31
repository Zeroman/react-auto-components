import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import {
  AutoConfigProvider,
  AutoTable,
  createHttpDataSource,
  createJsonDataSource,
  createRestDataSource,
  createZmApiDataSource,
  emptyQuery,
  withDataSourceCapabilities,
  type DataSource,
  type TableQuery,
} from "../src";

interface UserRow {
  id: string;
  name: string;
  status: string;
  age: number;
  created: string;
}

const sampleRows: UserRow[] = [
  { id: "1", name: "Alice", status: "active", age: 30, created: "2026-01-01" },
  { id: "2", name: "Bob", status: "paused", age: 25, created: "2026-01-02" },
];

const columns = [
  { key: "name" as const, label: "Name", type: "text" as const, filterable: true },
  { key: "status" as const, label: "Status", type: "text" as const, filterable: true },
  { key: "age" as const, label: "Age", type: "number" as const, filterable: true },
  { key: "created" as const, label: "Created", type: "date" as const, filterable: true },
];

describe("AutoTable query capabilities integration", () => {
  test("default REST defaults text filter and header single-select to eq, supports clearing, and hides OR", async () => {
    const u = userEvent.setup();
    const calls: string[] = [];
    const restSource = createRestDataSource<UserRow>({
      url: "/api/users",
      fetch: async (input) => {
        calls.push(String(input));
        return new Response(JSON.stringify({ items: sampleRows, total: 2 }), {
          status: 200,
        });
      },
    });

    render(
      <AutoConfigProvider>
        <AutoTable
          id="rest-default-ui"
          rowKey="id"
          dataSource={restSource}
          columns={columns}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );

    await waitFor(() => expect(calls.length).toBeGreaterThanOrEqual(1));

    // Settings -> Filter: Match only offers AND (disabled), Add condition defaults text column to eq.
    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: "Filter" }));
    const matchSelect = screen.getByLabelText("Match") as HTMLSelectElement;
    expect(Array.from(matchSelect.options).map((o) => o.value)).toEqual(["and"]);
    expect(matchSelect).toBeDisabled();

    await u.click(screen.getByRole("button", { name: "Add condition" }));
    const opSelect = screen.getByLabelText("Filter operator 1") as HTMLSelectElement;
    expect(opSelect.value).toBe("eq");
    expect(Array.from(opSelect.options).map((o) => o.value)).toEqual(["eq"]);

    await u.type(screen.getByLabelText("Filter value 1"), "Alice");
    await u.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() => expect(screen.queryByText("Table settings")).toBeNull());
    await waitFor(() => {
      const last = new URL(calls.at(-1)!, "http://localhost").searchParams;
      expect(last.get("name")).toBe("Alice");
    });

    // Header ColumnFilter: single-select radio with eq, clearable by both re-clicking radio and Clear button.
    await u.click(screen.getByRole("button", { name: "Filter Status" }));
    const activeRadio = await screen.findByRole("radio", { name: /active/ });
    expect(screen.queryByRole("checkbox", { name: /active/ })).toBeNull();
    await u.click(activeRadio);
    await waitFor(() => {
      const last = new URL(calls.at(-1)!, "http://localhost").searchParams;
      expect(last.get("status")).toBe("active");
    });

    // Clicking the already-selected radio clears the column filter.
    await u.click(screen.getByRole("radio", { name: /active/ }));
    await waitFor(() => {
      const last = new URL(calls.at(-1)!, "http://localhost").searchParams;
      expect(last.has("status")).toBe(false);
    });

    // Re-select and clear using the explicit Clear button.
    await u.click(screen.getByRole("radio", { name: /paused/ }));
    await waitFor(() => {
      const last = new URL(calls.at(-1)!, "http://localhost").searchParams;
      expect(last.get("status")).toBe("paused");
    });
    await u.click(screen.getByRole("button", { name: "Clear this column filter" }));
    await waitFor(() => {
      const last = new URL(calls.at(-1)!, "http://localhost").searchParams;
      expect(last.has("status")).toBe(false);
    });
  });

  test("REST sort: false and sort.format: pair link header sorting and Settings Sort tab", async () => {
    const u = userEvent.setup();
    const noSortCalls: string[] = [];
    const noSortRest = createRestDataSource<UserRow>({
      url: "/api/nosort",
      sort: false,
      fetch: async (input) => {
        noSortCalls.push(String(input));
        return new Response(JSON.stringify({ items: sampleRows, total: 2 }), {
          status: 200,
        });
      },
    });

    const { unmount } = render(
      <AutoConfigProvider>
        <AutoTable
          id="rest-nosort-ui"
          rowKey="id"
          dataSource={noSortRest}
          columns={columns}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );
    await waitFor(() => expect(noSortCalls.length).toBeGreaterThanOrEqual(1));
    expect(screen.getByRole("button", { name: "Sort Name" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sort Age" })).toBeDisabled();

    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: /^Sort$/ }));
    expect(screen.getByRole("button", { name: "Add sort" })).toBeDisabled();
    expect(
      screen.getByText("Sorting is disabled for the current data source."),
    ).toBeInTheDocument();
    unmount();

    // REST pair sort allows single sort only (Shift+click replaces instead of stacking, Settings caps at 1).
    const pairCalls: string[] = [];
    const pairRest = createRestDataSource<UserRow>({
      url: "/api/pair",
      sort: { format: "pair" },
      fetch: async (input) => {
        pairCalls.push(String(input));
        return new Response(JSON.stringify({ items: sampleRows, total: 2 }), {
          status: 200,
        });
      },
    });

    render(
      <AutoConfigProvider>
        <AutoTable
          id="rest-pair-ui"
          rowKey="id"
          dataSource={pairRest}
          columns={columns}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );
    await waitFor(() => expect(pairCalls.length).toBeGreaterThanOrEqual(1));

    await u.click(screen.getByRole("button", { name: "Sort Name" }));
    await waitFor(() => {
      const params = new URL(pairCalls.at(-1)!, "http://localhost").searchParams;
      expect(params.get("sort")).toBe("name");
      expect(params.get("order")).toBe("asc");
    });

    // Shift+click on Age replaces sort instead of producing a multi-column sort.
    await u.keyboard("{Shift>}");
    await u.click(screen.getByRole("button", { name: "Sort Age" }));
    await u.keyboard("{/Shift}");
    await waitFor(() => {
      const params = new URL(pairCalls.at(-1)!, "http://localhost").searchParams;
      expect(params.get("sort")).toBe("age");
      expect(params.get("order")).toBe("asc");
    });

    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: /^Sort/ }));
    expect(screen.getByRole("button", { name: "Add sort" })).toBeDisabled();
  });

  test("configured REST options unlock matching operators and header checkboxes", async () => {
    const u = userEvent.setup();
    const restConfigured = createRestDataSource<UserRow>({
      url: "/api/configured",
      filter: {
        arrayFormat: "csv",
        operatorSuffix: { contains: "_like", ge: "_gte", le: "_lte" },
      },
      fetch: async () =>
        new Response(JSON.stringify({ items: sampleRows, total: 2 }), {
          status: 200,
        }),
    });

    render(
      <AutoConfigProvider>
        <AutoTable
          id="rest-configured-ui"
          rowKey="id"
          dataSource={restConfigured}
          columns={columns}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );

    await waitFor(() =>
      expect(screen.getByLabelText("Select row 1")).toBeInTheDocument(),
    );

    // Header filter uses checkboxes because arrayFormat enables `in`.
    await u.click(screen.getByRole("button", { name: "Filter Status" }));
    expect(
      await screen.findByRole("checkbox", { name: /active/ }),
    ).toBeInTheDocument();
    await u.keyboard("{Escape}");

    // Settings Filter defaults text column to contains and shows configured operators only.
    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: "Filter" }));
    await u.click(screen.getByRole("button", { name: "Add condition" }));
    const opSelect = screen.getByLabelText("Filter operator 1") as HTMLSelectElement;
    expect(opSelect.value).toBe("contains");
    expect(Array.from(opSelect.options).map((o) => o.value)).toEqual([
      "eq",
      "ge",
      "le",
      "contains",
      "in",
      "between",
    ]);
  });

  test("custom data sources can declare capabilities via withDataSourceCapabilities and createHttpDataSource", async () => {
    const u = userEvent.setup();
    const containsOnly = withDataSourceCapabilities<DataSource<UserRow>>(
      async () => ({ rows: sampleRows, total: 2 }),
      {
        operators: ["contains"],
        logicalOperators: ["and"],
        sort: "none",
      },
    );

    const { unmount } = render(
      <AutoConfigProvider config={{ sources: { custom: containsOnly } }}>
        <AutoTable
          id="custom-caps-ui"
          rowKey="id"
          source="custom"
          columns={columns}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );

    await waitFor(() =>
      expect(screen.getByLabelText("Select row 1")).toBeInTheDocument(),
    );
    // Neither `in` nor `eq` is supported -> header filter buttons are hidden so users cannot create unsupported filters.
    expect(screen.queryByRole("button", { name: "Filter Name" })).toBeNull();
    expect(screen.getByRole("button", { name: "Sort Name" })).toBeDisabled();

    // Settings Filter only offers text columns (number/date cannot use `contains`).
    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: "Filter" }));
    await u.click(screen.getByRole("button", { name: "Add condition" }));
    const fieldSelect = screen.getByLabelText("Filter field 1") as HTMLSelectElement;
    expect(Array.from(fieldSelect.options).map((o) => o.value)).toEqual([
      "name",
      "status",
    ]);
    const opSelect = screen.getByLabelText("Filter operator 1") as HTMLSelectElement;
    expect(Array.from(opSelect.options).map((o) => o.value)).toEqual(["contains"]);
    unmount();

    const httpCustom = createHttpDataSource<UserRow>({
      buildRequest: () => ({ url: "/api/custom" }),
      fetch: async () =>
        new Response(JSON.stringify({ rows: sampleRows, total: 2 }), {
          status: 200,
        }),
      capabilities: { operators: ["eq"], logicalOperators: ["and"], sort: "single" },
    });
    render(
      <AutoConfigProvider>
        <AutoTable
          id="http-custom-caps"
          rowKey="id"
          dataSource={httpCustom}
          columns={columns}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Select row 1")).toBeInTheDocument(),
    );
    await u.click(screen.getByRole("button", { name: "Filter Name" }));
    expect(await screen.findByRole("radio", { name: /Alice/ })).toBeInTheDocument();
  });

  test("switching data sources live updates header filters, sorting, Settings UI, and validation without breaking local or zm_api", async () => {
    const u = userEvent.setup();
    const jsonSource = createJsonDataSource<UserRow>({
      url: "/api/search",
      fetch: async () =>
        new Response(JSON.stringify({ rows: sampleRows, total: 2 }), {
          status: 200,
        }),
    });
    const strictRest = createRestDataSource<UserRow>({
      url: "/api/strict",
      sort: false,
      fetch: async () =>
        new Response(JSON.stringify({ items: sampleRows, total: 2 }), {
          status: 200,
        }),
    });
    const zmSource = createZmApiDataSource<UserRow>({
      url: "/users/page",
      fetch: async () =>
        new Response(JSON.stringify({ items: sampleRows, total: 2 }), {
          status: 200,
        }),
    });

    const onQueryChange = vi.fn();
    function SwitchHost() {
      const [mode, setMode] = useState<"json" | "rest" | "zm" | "local">("json");
      const [query, setQuery] = useState<TableQuery>({
        pageIndex: 0,
        pageSize: 10,
        sort: [{ id: "name", desc: false }],
        filter: {
          kind: "group",
          operator: "or",
          children: [
            { kind: "condition", field: "name", operator: "contains", value: "Ali" },
          ],
        },
      });
      const common = {
        id: "switch-caps-table",
        rowKey: "id" as const,
        columns,
        query,
        onQueryChange: (next: TableQuery) => {
          onQueryChange(next);
          setQuery(next);
        },
        persistence: false,
        virtual: false,
      };
      return (
        <AutoConfigProvider>
          <button type="button" onClick={() => setMode("json")}>use-json</button>
          <button type="button" onClick={() => setMode("rest")}>use-rest</button>
          <button type="button" onClick={() => setMode("zm")}>use-zm</button>
          <button type="button" onClick={() => setMode("local")}>use-local</button>
          {mode === "local" ? (
            <AutoTable {...common} data={sampleRows} />
          ) : (
            <AutoTable
              {...common}
              dataSource={
                mode === "json"
                  ? jsonSource
                  : mode === "rest"
                    ? strictRest
                    : zmSource
              }
            />
          )}
        </AutoConfigProvider>
      );
    }

    render(<SwitchHost />);
    await waitFor(() =>
      expect(screen.getByLabelText("Select row 1")).toBeInTheDocument(),
    );

    // 1. JSON mode: sorting enabled, header filter uses checkboxes on Status and Created.
    expect(screen.getByRole("button", { name: "Sort Name" })).not.toBeDisabled();
    await u.click(screen.getByRole("button", { name: "Filter Status" }));
    expect(await screen.findByRole("checkbox", { name: /active/ })).toBeInTheDocument();
    await u.keyboard("{Escape}");

    // 2. Switch to strict REST (sort: false, operators: ["eq"], logicalOperators: ["and"]).
    await u.click(screen.getByRole("button", { name: "use-rest" }));
    expect(screen.getByRole("button", { name: "Sort Name" })).toBeDisabled();
    await u.click(screen.getByRole("button", { name: "Filter Status" }));
    expect(await screen.findByRole("radio", { name: /active/ })).toBeInTheDocument();
    await u.keyboard("{Escape}");

    // Submitting existing incompatible sort/OR/contains in Settings is blocked with RAC-QUERY-UNSUPPORTED.
    await u.click(screen.getByText("Settings"));
    const dialog = screen.getByTestId("rac-dialog");
    onQueryChange.mockClear();
    await u.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(onQueryChange).not.toHaveBeenCalled();
    await within(dialog).findByText(
      /sorting is disabled for the current data source[\s\S]*RAC-QUERY-UNSUPPORTED/,
    );
    // Even after removing the sort rule, incompatible OR/contains filter is still blocked.
    await u.click(within(dialog).getByRole("button", { name: /^Sort/ }));
    await u.click(within(dialog).getByRole("button", { name: "Remove" }));
    await u.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(onQueryChange).not.toHaveBeenCalled();
    await within(dialog).findByText(
      /logical "or" group is not supported[\s\S]*RAC-QUERY-UNSUPPORTED/,
    );
    await u.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByText("Table settings")).toBeNull());

    // 3. Switch to zm_api: sorting re-enabled, Status uses checkboxes, Created (date) uses radio.
    await u.click(screen.getByRole("button", { name: "use-zm" }));
    expect(screen.getByRole("button", { name: "Sort Name" })).not.toBeDisabled();
    await u.click(screen.getByRole("button", { name: "Filter Status" }));
    expect(await screen.findByRole("checkbox", { name: /active/ })).toBeInTheDocument();
    await u.keyboard("{Escape}");
    await u.click(screen.getByRole("button", { name: "Filter Created" }));
    expect(await screen.findByRole("radio", { name: /2026-01-01/ })).toBeInTheDocument();
    await u.keyboard("{Escape}");

    // 4. Switch to local data: sorting enabled, Created (date) restores checkbox multi-select.
    await u.click(screen.getByRole("button", { name: "use-local" }));
    expect(screen.getByRole("button", { name: "Sort Name" })).not.toBeDisabled();
    await u.click(screen.getByRole("button", { name: "Filter Created" }));
    expect(await screen.findByRole("checkbox", { name: /2026-01-01/ })).toBeInTheDocument();
  });
});

test("REST settings keep conflicting filters editable until the user fixes them", async () => {
  const u = userEvent.setup();
  const headers = vi.fn(() => ({}));
  const onQueryChange = vi.fn();
  const source = createRestDataSource<UserRow>({
    url: "/users",
    headers,
    fetch: async () => Response.json({ rows: sampleRows, total: 2 }),
  });
  render(
    <AutoConfigProvider>
      <AutoTable
        id="rest-preflight"
        rowKey="id"
        columns={columns}
        dataSource={source}
        persistence={false}
        virtual={false}
        onQueryChange={onQueryChange}
      />
    </AutoConfigProvider>,
  );
  await screen.findByText("Alice");
  const count = headers.mock.calls.length;
  await u.click(screen.getByText("Settings"));
  const dialog = within(screen.getByTestId("rac-dialog"));
  await u.click(dialog.getByRole("button", { name: "Filter" }));
  for (const [i, value] of ["Alice", "active"].entries()) {
    await u.click(dialog.getByRole("button", { name: "Add condition" }));
    await u.type(dialog.getByLabelText(`Filter value ${i + 1}`), value);
  }
  await u.click(dialog.getByRole("button", { name: "OK" }));
  await dialog.findByText(/specified more than once/);
  expect(onQueryChange).not.toHaveBeenCalled();
  expect(headers).toHaveBeenCalledTimes(count);
  expect(dialog.getByLabelText("Filter value 1")).toHaveValue("Alice");
  await u.selectOptions(dialog.getByLabelText("Filter field 2"), "status");
  const value = dialog.getByLabelText("Filter value 2");
  await u.clear(value);
  await u.type(value, "active");
  await u.click(dialog.getByRole("button", { name: "OK" }));
  await waitFor(() => expect(screen.queryByText("Table settings")).toBeNull());
  expect(onQueryChange).toHaveBeenCalledTimes(1);
  await waitFor(() => expect(headers).toHaveBeenCalledTimes(count + 1));
});

test("controlled REST header rejects disallowed sort before proposing a change", async () => {
  const u = userEvent.setup();
  const onQueryChange = vi.fn();
  const source = createRestDataSource<UserRow>({
    url: "/users",
    allowedFields: ["age"],
    fetch: async () => Response.json({ rows: sampleRows, total: 2 }),
  });
  render(
    <AutoConfigProvider>
      <AutoTable
        id="rest-preflight-controlled"
        rowKey="id"
        columns={columns}
        query={{ pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery }}
        dataSource={withDataSourceCapabilities(source, {})}
        persistence={false}
        virtual={false}
        onQueryChange={onQueryChange}
      />
    </AutoConfigProvider>,
  );
  await screen.findByText("Alice");
  await u.click(screen.getByRole("button", { name: "Sort Name" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("RAC-QUERY-FIELD");
  expect(onQueryChange).not.toHaveBeenCalled();
  expect(screen.getByText("Alice")).toBeInTheDocument();
  await u.click(screen.getByRole("button", { name: "Sort Age" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(onQueryChange).toHaveBeenCalledTimes(1);
});

test("automatic checks never double-call custom REST serializers", async () => {
  const u = userEvent.setup();
  const serialize = vi.fn(() => "name");
  const source = createRestDataSource<UserRow>({
    url: "/users",
    sort: { serialize },
    fetch: async () => Response.json({ rows: sampleRows, total: 2 }),
  });
  render(
    <AutoConfigProvider>
      <AutoTable
        id="rest-preflight-custom"
        rowKey="id"
        columns={columns}
        dataSource={source}
        persistence={false}
        virtual={false}
      />
    </AutoConfigProvider>,
  );
  await screen.findByText("Alice");
  serialize.mockClear();
  await u.click(screen.getByRole("button", { name: "Sort Name" }));
  await waitFor(() => expect(serialize).toHaveBeenCalledTimes(1));
});
