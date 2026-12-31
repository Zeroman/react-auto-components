import { useState } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, test, vi } from "vitest";
import {
  ApiProblemError,
  AutoConfigProvider,
  AutoTable,
  apiProblemMeta,
  createJsonDataSource,
  createRestDataSource,
  createZmApiDataSource,
  emptyQuery,
  errorMessage,
  parseApiProblem,
  type QueryNode,
  type TableQuery,
} from "../src";
import { FilterEditor } from "../src/components/AutoTable/FilterEditor";

describe("createZmApiDataSource", () => {
  test("sends GET page params encoded once, omits empty rsql/sort and maps fields", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(
        JSON.stringify({
          page_num: 2,
          page_size: 10,
          total: 21,
          items: [{ id: 1, name: "John" }],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    });
    const source = createZmApiDataSource<{ id: number; name: string }>({
      url: "/users/page",
      fetch: fetchMock as unknown as typeof fetch,
      fieldMap: { keyword: "name", created: "created_at" },
      fieldTypes: { keyword: "string", age: "integer" },
      allowedFields: ["name", "created_at", "age", "id"],
    });

    const filter: QueryNode = {
      kind: "group",
      operator: "and",
      children: [
        {
          kind: "condition",
          field: "keyword",
          operator: "contains",
          value: "John",
        },
        {
          kind: "condition",
          field: "age",
          operator: "ne",
          value: 0,
        },
      ],
    };
    const result = await source(
      {
        pageIndex: 1,
        pageSize: 10,
        filter,
        sort: [{ id: "created", desc: true }],
      },
      { signal: new AbortController().signal },
    );
    expect(result.total).toBe(21);
    expect(result.rows).toEqual([{ id: 1, name: "John" }]);
    expect(calls[0]).toContain("/users/page?");
    // Percent signs are encoded once (%25), not twice (%2525).
    expect(calls[0]).not.toContain("%2525");
    const decoded = new URL(calls[0], "http://localhost").searchParams;
    expect(decoded.get("page_num")).toBe("2");
    expect(decoded.get("page_size")).toBe("10");
    expect(decoded.get("sort")).toBe("created_at desc");
    expect(decoded.get("rsql")).toBe('(name=="%John%";age!=0)');
  });

  test("clears stale rsql, sort, and unused pagination params from url and static params", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const pageSource = createZmApiDataSource<{ id: number }>({
      url: "/users/page?rsql=old==1&sort=id%20desc&limit=99",
      params: { rsql: "param==1", sort: "name asc", tenant: "acme" },
      fetch: fetchMock as unknown as typeof fetch,
    });
    await pageSource(
      { pageIndex: 0, pageSize: 20, filter: emptyQuery, sort: [] },
      { signal: new AbortController().signal },
    );
    const pageParams = new URL(calls[0], "http://localhost").searchParams;
    expect(pageParams.has("rsql")).toBe(false);
    expect(pageParams.has("sort")).toBe(false);
    expect(pageParams.has("limit")).toBe(false);
    expect(pageParams.get("tenant")).toBe("acme");
    expect(pageParams.get("page_num")).toBe("1");
    expect(pageParams.get("page_size")).toBe("20");

    const listSource = createZmApiDataSource<{ id: number }>({
      url: "/users?page_num=5&page_size=50&rsql=old==1&sort=id%20asc",
      mode: "list",
      limit: 30,
      fetch: fetchMock as unknown as typeof fetch,
    });
    await listSource(
      { pageIndex: 2, pageSize: 10, filter: emptyQuery, sort: [] },
      { signal: new AbortController().signal },
    );
    const listParams = new URL(calls[1], "http://localhost").searchParams;
    expect(listParams.has("page_num")).toBe(false);
    expect(listParams.has("page_size")).toBe(false);
    expect(listParams.has("rsql")).toBe(false);
    expect(listParams.has("sort")).toBe(false);
    expect(listParams.get("limit")).toBe("30");
  });

  test("omits rsql and sort when filters and sorts are empty", async () => {
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, _init?: RequestInit) =>
        new Response(JSON.stringify({ items: [], total: 0 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const source = createZmApiDataSource<{ id: number }>({
      url: "/users/page",
      fetch: fetchMock as unknown as typeof fetch,
    });
    await source(
      {
        pageIndex: 0,
        pageSize: 20,
        filter: emptyQuery,
        sort: [],
      },
      { signal: new AbortController().signal },
    );
    const calledUrl = String(fetchMock.mock.calls[0][0]);
    const decoded = new URL(calledUrl, "http://localhost").searchParams;
    expect(decoded.has("rsql")).toBe(false);
    expect(decoded.has("sort")).toBe(false);
    expect(decoded.get("page_num")).toBe("1");
  });

  test("turns 400 application/problem+json into ApiProblemError", async () => {
    const response = new Response(
      JSON.stringify({
        type: "about:blank",
        title: "Bad Request",
        detail:
          "Invalid query: a referenced field is not available for this resource",
        status: 400,
        error_code: "invalid_rsql",
        request_id: "req-42",
        retryable: false,
      }),
      {
        status: 400,
        statusText: "Bad Request",
        headers: { "Content-Type": "application/problem+json" },
      },
    );
    const problem = await parseApiProblem(response);
    expect(problem).toBeInstanceOf(ApiProblemError);
    expect(problem.errorCode).toBe("invalid_rsql");
    expect(problem.requestId).toBe("req-42");
    expect(problem.message).toContain("req-42");
  });

  test("rejects non-2xx fetch with ApiProblemError", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            detail: "Bad filter",
            error_code: "invalid_rsql",
            request_id: "req-http",
          }),
          {
            status: 400,
            headers: { "Content-Type": "application/problem+json" },
          },
        ),
    );
    const source = createZmApiDataSource<{ id: number }>({
      url: "/users/page",
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(
      source(
        { pageIndex: 0, pageSize: 10, filter: emptyQuery, sort: [] },
        { signal: new AbortController().signal },
      ),
    ).rejects.toMatchObject({
      name: "ApiProblemError",
      status: 400,
      errorCode: "invalid_rsql",
      requestId: "req-http",
    });
  });

  test("preserves URL #hash, merges existing query params without duplicates, and ignores prototype keys in sort fieldMap", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const source = createZmApiDataSource<{ id: number }>({
      url: "/users/page?page_num=99&tenant=acme#section",
      fieldMap: { id: "id" },
      fetch: fetchMock as unknown as typeof fetch,
    });
    await source(
      { pageIndex: 1, pageSize: 20, filter: emptyQuery, sort: [] },
      { signal: new AbortController().signal },
    );
    expect(calls[0]).toMatch(/#section$/);
    const [beforeHash, hash] = calls[0].split("#");
    expect(hash).toBe("section");
    const params = new URL(beforeHash, "http://localhost").searchParams;
    expect(params.getAll("page_num")).toEqual(["2"]);
    expect(params.get("page_size")).toBe("20");
    expect(params.get("tenant")).toBe("acme");

    await expect(
      source(
        {
          pageIndex: 0,
          pageSize: 10,
          filter: emptyQuery,
          sort: [{ id: "__proto__", desc: false }],
        },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/__proto__/);
  });

  test("errorMessage and apiProblemMeta skip empty strings and handle camelCase requestId", () => {
    expect(
      errorMessage({ detail: "", message: "Fallback", request_id: "req-1" }),
    ).toBe("Fallback (request_id: req-1)");
    expect(errorMessage({ detail: "Bad", requestId: "req-2" })).toBe(
      "Bad (request_id: req-2)",
    );
    expect(
      apiProblemMeta({
        errorCode: "",
        error_code: "invalid_rsql",
        requestId: "",
        request_id: "req-3",
      }),
    ).toEqual({
      errorCode: "invalid_rsql",
      requestId: "req-3",
      invalidQuery: true,
    });
  });
});

describe("zm_api compatibility in FilterEditor and AutoTable", () => {
  test("FilterEditor excludes non-filterable fields and restricts date in/notIn only for zm_api", async () => {
    const u = userEvent.setup();
    const zmSource = createZmApiDataSource<{
      age: number;
      title: string;
      created: string;
      internal: string;
    }>({
      url: "/users/page",
      fetch: async () =>
        new Response(
          JSON.stringify({
            items: [
              { age: 20, title: "hello", created: "2026-01-01", internal: "x" },
            ],
            total: 1,
          }),
          { status: 200 },
        ),
    });
    const { unmount } = render(
      <AutoConfigProvider config={{ sources: { zmUsers: zmSource } }}>
        <AutoTable
          id="filter-editor-schema-rules-zm"
          source="zmUsers"
          rowKey="age"
          columns={[
            { key: "title", label: "Title", type: "text" },
            { key: "age", label: "Age", type: "number" },
            { key: "created", label: "Created", type: "date" },
            { key: "internal", label: "Internal", filterable: false },
          ]}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );
    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: "Filter" }));
    await u.click(screen.getByRole("button", { name: "Add condition" }));

    const fieldSelect = screen.getByLabelText(
      "Filter field 1",
    ) as HTMLSelectElement;
    expect(Array.from(fieldSelect.options).map((o) => o.value)).toEqual([
      "title",
      "age",
      "created",
    ]);

    await u.selectOptions(fieldSelect, "age");
    const operatorSelect = screen.getByLabelText(
      "Filter operator 1",
    ) as HTMLSelectElement;
    expect(
      Array.from(operatorSelect.options).map((o) => o.value),
    ).not.toContain("contains");

    await u.selectOptions(fieldSelect, "created");
    const dateOps = Array.from(operatorSelect.options).map((o) => o.value);
    expect(dateOps).not.toContain("contains");
    expect(dateOps).not.toContain("in");
    expect(dateOps).not.toContain("notIn");
    unmount();

    // Local tables preserve date in/notIn.
    render(
      <AutoConfigProvider>
        <AutoTable
          id="filter-editor-schema-rules-local"
          data={[
            { age: 20, title: "hello", created: "2026-01-01", internal: "x" },
          ]}
          rowKey="age"
          columns={[
            { key: "title", label: "Title", type: "text" },
            { key: "age", label: "Age", type: "number" },
            { key: "created", label: "Created", type: "date" },
            { key: "internal", label: "Internal", filterable: false },
          ]}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );
    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: "Filter" }));
    await u.click(screen.getByRole("button", { name: "Add condition" }));
    await u.selectOptions(screen.getByLabelText("Filter field 1"), "created");
    const localDateOps = Array.from(
      (screen.getByLabelText("Filter operator 1") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(localDateOps).toContain("in");
    expect(localDateOps).toContain("notIn");
    expect(localDateOps).not.toContain("contains");
  });

  test("settings OK rejects invalid numeric text without sending a request", async () => {
    const u = userEvent.setup();
    const onQueryChange = vi.fn();
    render(
      <AutoConfigProvider>
        <AutoTable
          id="filter-invalid-number-guard"
          data={[{ id: "1", age: 10 }]}
          rowKey="id"
          columns={[{ key: "age", label: "Age", type: "number" }]}
          persistence={false}
          virtual={false}
          onQueryChange={onQueryChange}
        />
      </AutoConfigProvider>,
    );
    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: "Filter" }));
    await u.click(screen.getByRole("button", { name: "Add condition" }));
    const input = screen.getByLabelText("Filter value 1");
    await u.type(input, "abc");
    onQueryChange.mockClear();
    await u.click(screen.getByRole("button", { name: "OK" }));
    expect(onQueryChange).not.toHaveBeenCalled();
    await screen.findByText(/expects numeric filter values/);
  });

  test("shows invalid_rsql detail and request_id, offers Clear filters instead of blind Retry", async () => {
    const u = userEvent.setup();
    const source = vi.fn(async (query: TableQuery) => {
      if (query.filter.kind === "group" && query.filter.children.length > 0) {
        throw new ApiProblemError({
          status: 400,
          detail:
            "Invalid query: a referenced field is not available for this resource",
          errorCode: "invalid_rsql",
          requestId: "req-table-1",
          retryable: false,
        });
      }
      return { rows: [{ id: "1", name: "Alice" }], total: 1 };
    });
    const initialFilter: QueryNode = {
      kind: "group",
      operator: "and",
      children: [
        { kind: "condition", field: "name", operator: "eq", value: "ghost" },
      ],
    };
    function Host() {
      const [query, setQuery] = useState<TableQuery>({
        pageIndex: 0,
        pageSize: 10,
        sort: [],
        filter: initialFilter,
      });
      return (
        <AutoTable
          id="invalid-rsql-recovery"
          rowKey="id"
          columns={[{ key: "name", label: "Name" }]}
          dataSource={source}
          query={query}
          onQueryChange={setQuery}
          persistence={false}
          virtual={false}
        />
      );
    }
    render(<Host />);
    const alert = await screen.findByRole("alert");
    await waitFor(() => expect(alert.textContent).toContain("req-table-1"));
    expect(alert.textContent).toContain("a referenced field is not available");
    expect(screen.queryByTestId("rac-retry")).toBeNull();
    await u.click(screen.getByTestId("rac-clear-filters"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(screen.getByText("Alice")).toBeInTheDocument();
  });

  test("controlled filters distinguish null, undefined, non-finite numbers and literal tags", async () => {
    const source = vi.fn(async (_query: TableQuery) => ({
      rows: [] as { id: string }[],
      total: 0,
    }));
    const table = (value: unknown) => (
      <AutoTable
        id="typed-query-key"
        rowKey="id"
        columns={[{ key: "id", label: "ID" }]}
        dataSource={source}
        query={{
          pageIndex: 0,
          pageSize: 10,
          sort: [],
          filter: { kind: "condition", field: "id", operator: "in", value: [value] },
        }}
        persistence={false}
      />
    );
    const { rerender } = render(table(null));
    await waitFor(() => expect(source).toHaveBeenCalledTimes(1));
    const values = [NaN, Infinity, -Infinity, "number:-Infinity", undefined, "undefined", null];
    for (const [i, value] of values.entries()) {
      rerender(table(value));
      await waitFor(() => expect(source).toHaveBeenCalledTimes(i + 2));
    }
  });

  test("preserves Date local day and refetches when switched to its ISO string", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const source = createZmApiDataSource<{ id: string; birthday: string }>({
      url: "/users/page",
      fieldTypes: { birthday: "date" },
      fetch: fetchMock as unknown as typeof fetch,
    });
    const birthday = new Date(2026, 0, 2);
    const table = (value: Date | string) => (
      <AutoTable
        id="date-preservation"
        rowKey="id"
        columns={[{ key: "birthday", label: "Birthday", type: "date" }]}
        dataSource={source}
        query={{
          pageIndex: 0,
          pageSize: 10,
          sort: [],
          filter: {
            kind: "group",
            operator: "and",
            children: [
              {
                kind: "condition",
                field: "birthday",
                operator: "eq",
                value,
              },
            ],
          },
        }}
        persistence={false}
        virtual={false}
      />
    );
    const { rerender } = render(table(birthday));
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    const params = new URL(calls[0], "http://localhost").searchParams;
    expect(params.get("rsql")).toBe('birthday=="2026-01-02"');
    rerender(table(new Date(birthday.getTime())));
    const iso = birthday.toISOString();
    rerender(table(iso));
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(new URL(calls[1], "http://localhost").searchParams.get("rsql"))
      .toBe(`birthday=="${iso.slice(0, 10)}"`);
  });

  test("FilterEditor allows typing multi-value in, between ranges, and decimal numbers", async () => {
    const u = userEvent.setup();
    function Host({ initial }: { initial: QueryNode }) {
      const [value, setValue] = useState<QueryNode>(initial);
      return (
        <AutoConfigProvider>
          <FilterEditor
            columns={[
              { key: "tag", label: "Tag", type: "text" },
              { key: "amount", label: "Amount", type: "number" },
            ]}
            value={value}
            onChange={setValue}
          />
        </AutoConfigProvider>
      );
    }

    const { unmount } = render(
      <Host
        initial={{
          kind: "condition",
          field: "tag",
          operator: "in",
          value: [],
        }}
      />,
    );
    const inInput = screen.getByLabelText("Filter value 1") as HTMLInputElement;
    await u.type(inInput, "a,b");
    expect(inInput.value).toBe("a,b");
    unmount();

    const { unmount: unmountBetween } = render(
      <Host
        initial={{
          kind: "condition",
          field: "amount",
          operator: "between",
          value: ["", ""],
        }}
      />,
    );
    const betweenInput = screen.getByLabelText(
      "Filter value 1",
    ) as HTMLInputElement;
    expect(betweenInput.value).toBe("");
    await u.type(betweenInput, "100,200");
    expect(betweenInput.value).toBe("100,200");
    await u.clear(betweenInput);
    expect(betweenInput.value).toBe("");
    unmountBetween();

    render(
      <Host
        initial={{
          kind: "condition",
          field: "amount",
          operator: "eq",
          value: "",
        }}
      />,
    );
    const numInput = screen.getByLabelText(
      "Filter value 1",
    ) as HTMLInputElement;
    await u.type(numInput, "1.5");
    expect(numInput.value).toBe("1.5");
    await u.clear(numInput);
    await u.type(numInput, "-0.5");
    expect(numInput.value).toBe("-0.5");
  });

  test("ColumnFilter uses single-select eq on zm_api date columns and keeps multi-select in on local/other sources", async () => {
    const u = userEvent.setup();
    const zmSource = createZmApiDataSource<{ id: string; created: string }>({
      url: "/users/page",
      fetch: async () =>
        new Response(
          JSON.stringify({
            items: [
              { id: "1", created: "2026-01-01" },
              { id: "2", created: "2026-01-02" },
            ],
            total: 2,
          }),
          { status: 200 },
        ),
    });
    const { unmount } = render(
      <AutoConfigProvider>
        <AutoTable
          id="date-header-filter-zm"
          rowKey="id"
          dataSource={zmSource}
          columns={[
            {
              key: "created",
              label: "Created",
              type: "date",
              filterable: true,
            },
          ]}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Select row 1")).toBeInTheDocument(),
    );
    await u.click(screen.getByRole("button", { name: "Filter Created" }));
    const radio = await screen.findByRole("radio", { name: /2026-01-02/ });
    await u.click(radio);
    await u.keyboard("{Escape}");
    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() =>
      expect(screen.queryByText("Table settings")).toBeNull(),
    );
    unmount();

    // Local table keeps checkbox multi-select `in` on date columns.
    const local = render(
      <AutoConfigProvider>
        <AutoTable
          id="date-header-filter-local"
          rowKey="id"
          data={[
            { id: "1", created: "2026-01-01" },
            { id: "2", created: "2026-01-02" },
            { id: "3", created: "2026-01-03" },
          ]}
          columns={[
            {
              key: "created",
              label: "Created",
              type: "date",
              filterable: true,
            },
          ]}
          persistence={false}
          virtual={false}
        />
      </AutoConfigProvider>,
    );
    await u.click(screen.getByRole("button", { name: "Filter Created" }));
    const c1 = await screen.findByRole("checkbox", { name: /2026-01-01/ });
    const c2 = screen.getByRole("checkbox", { name: /2026-01-02/ });
    await u.click(c1);
    await u.click(c2);
    await u.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.getByLabelText("Select row 1")).toBeInTheDocument();
      expect(screen.getByLabelText("Select row 2")).toBeInTheDocument();
      expect(screen.queryByLabelText("Select row 3")).toBeNull();
    });
    await u.click(screen.getByText("Settings"));
    await u.click(screen.getByRole("button", { name: "OK" }));
    await waitFor(() =>
      expect(screen.queryByText("Table settings")).toBeNull(),
    );
    local.unmount();

    // REST and JSON sources also keep checkbox multi-select `in` on date columns.
    for (const [id, dataSource] of [
      [
        "date-header-filter-rest",
        createRestDataSource<{ id: string; created: string }>({
          url: "/api/items",
          filter: { arrayFormat: "csv" },
          fetch: async () =>
            new Response(
              JSON.stringify({
                items: [{ id: "1", created: "2026-01-01" }],
                total: 1,
              }),
              { status: 200 },
            ),
        }),
      ],
      [
        "date-header-filter-json",
        createJsonDataSource<{ id: string; created: string }>({
          url: "/api/items/search",
          fetch: async () =>
            new Response(
              JSON.stringify({
                items: [{ id: "1", created: "2026-01-01" }],
                total: 1,
              }),
              { status: 200 },
            ),
        }),
      ],
    ] as const) {
      const view = render(
        <AutoConfigProvider>
          <AutoTable
            id={id}
            rowKey="id"
            dataSource={dataSource}
            columns={[
              {
                key: "created",
                label: "Created",
                type: "date",
                filterable: true,
              },
            ]}
            persistence={false}
            virtual={false}
          />
        </AutoConfigProvider>,
      );
      await waitFor(() =>
        expect(screen.getByLabelText("Select row 1")).toBeInTheDocument(),
      );
      await u.click(screen.getByRole("button", { name: "Filter Created" }));
      expect(
        await screen.findByRole("checkbox", { name: /2026-01-01/ }),
      ).toBeInTheDocument();
      view.unmount();
    }
  });

  test("Clear filters avoids premature retry on async controlled updates and appends requestId without detail", async () => {
    const u = userEvent.setup();
    const seenFilters: QueryNode[] = [];
    const source = vi.fn(async (query: TableQuery) => {
      seenFilters.push(query.filter);
      if (query.filter.kind === "group" && query.filter.children.length > 0) {
        const err = Object.assign(new Error("Invalid filter from backend"), {
          errorCode: "invalid_rsql",
          requestId: "req-no-detail",
        });
        throw err;
      }
      return { rows: [{ id: "1", name: "Bob" }], total: 1 };
    });
    function AsyncHost() {
      const [query, setQuery] = useState<TableQuery>({
        pageIndex: 0,
        pageSize: 10,
        sort: [],
        filter: {
          kind: "group",
          operator: "and",
          children: [
            { kind: "condition", field: "name", operator: "eq", value: "bad" },
          ],
        },
      });
      return (
        <AutoTable
          id="async-clear-filters"
          rowKey="id"
          columns={[{ key: "name", label: "Name" }]}
          dataSource={source}
          query={query}
          onQueryChange={(next) => {
            setTimeout(() => setQuery(next), 0);
          }}
          persistence={false}
          virtual={false}
        />
      );
    }
    render(<AsyncHost />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("req-no-detail");
    expect(source).toHaveBeenCalledTimes(1);
    await u.click(screen.getByTestId("rac-clear-filters"));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(source).toHaveBeenCalledTimes(2);
    expect(seenFilters[1]).toEqual(emptyQuery);
  });
});
