import { describe, expect, test, vi } from "vitest";
import {
  ApiProblemError,
  createHttpDataSource,
  createJsonDataSource,
  createRestDataSource,
  emptyQuery,
  getDataSourceCapabilities,
  withDataSourceCapabilities,
  type DataSource,
  type QueryNode,
} from "../src";

const condition = (
  field: string,
  operator: QueryNode extends infer N
    ? N extends { kind: "condition"; operator: infer O }
      ? O
      : never
    : never,
  value: unknown,
  ignoreCase?: boolean,
): QueryNode => ({ kind: "condition", field, operator, value, ignoreCase });

const group = (operator: "and" | "or", children: QueryNode[]): QueryNode => ({
  kind: "group",
  operator,
  children,
});

describe("createHttpDataSource", () => {
  test("supports custom buildRequest, parseResponse, mapRow, headers precedence, and fetch", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ payload: [{ id: 1, label: "A" }], count: 9 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const source = createHttpDataSource<{ id: string; title: string }>({
      fetch: fetchMock as unknown as typeof fetch,
      headers: async () => ({
        Authorization: "Bearer token",
        "X-Source": "base",
        "X-Keep": "yes",
      }),
      buildRequest: (query) => ({
        url: `/custom?p=${query.pageIndex}`,
        method: "POST",
        headers: { "X-Source": "request", "Content-Type": "text/plain" },
        body: "hello",
        init: { credentials: "include" },
      }),
      parseResponse: async (response) => {
        const json = (await response.json()) as {
          payload: { id: number; label: string }[];
          count: number;
        };
        return {
          rows: json.payload.map((item) => ({
            id: String(item.id),
            title: item.label,
          })),
          total: json.count,
        };
      },
      mapRow: (row) => ({
        id: String(row.id),
        title: `${String(row.title)}!`,
      }),
    });

    const result = await source(
      { pageIndex: 2, pageSize: 10, sort: [], filter: emptyQuery },
      { signal: new AbortController().signal },
    );
    expect(result).toEqual({ rows: [{ id: "1", title: "A!" }], total: 9 });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/custom?p=2");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe("hello");
    expect(init?.credentials).toBe("include");
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer token");
    expect(headers.get("X-Source")).toBe("request");
    expect(headers.get("X-Keep")).toBe("yes");
    expect(headers.get("Content-Type")).toBe("text/plain");
    expect(headers.get("Accept")).toBe("application/json");
  });

  test("combines table signal, options signal, and request signal", async () => {
    let seenSignal: AbortSignal | undefined;
    const baseController = new AbortController();
    const requestController = new AbortController();
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        seenSignal = init?.signal ?? undefined;
        expect(seenSignal?.aborted).toBe(false);
        // Abort while the request is in flight so listeners are still attached.
        baseController.abort(new DOMException("cancelled", "AbortError"));
        expect(seenSignal?.aborted).toBe(true);
        return new Response(JSON.stringify([{ id: 1 }]), { status: 200 });
      },
    );
    const source = createHttpDataSource<{ id: number }>({
      fetch: fetchMock as unknown as typeof fetch,
      signal: baseController.signal,
      buildRequest: () => ({
        url: "/items",
        signal: requestController.signal,
      }),
    });
    const tableController = new AbortController();
    const res = await source(
      { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
      { signal: tableController.signal },
    );
    expect(res).toEqual({ rows: [{ id: 1 }], total: 1 });

    // After settling, listeners are cleaned up so a subsequent abort does not leak.
    const table2 = new AbortController();
    const request2 = new AbortController();
    let settledSignal: AbortSignal | undefined;
    const source2 = createHttpDataSource<{ id: number }>({
      fetch: async (_input, init) => {
        settledSignal = init?.signal ?? undefined;
        return new Response(JSON.stringify([]), { status: 200 });
      },
      signal: request2.signal,
      buildRequest: () => ({ url: "/items" }),
    });
    await source2(
      { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
      { signal: table2.signal },
    );
    table2.abort();
    expect(settledSignal?.aborted).toBe(false);

    const alreadyAborted = new AbortController();
    alreadyAborted.abort(new Error("stop"));
    const abortedSource = createHttpDataSource<{ id: number }>({
      fetch: async (_input, init) => {
        seenSignal = init?.signal ?? undefined;
        return new Response(JSON.stringify([]), { status: 200 });
      },
      signal: alreadyAborted.signal,
      buildRequest: () => ({ url: "/items" }),
    });
    await abortedSource(
      { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
      { signal: new AbortController().signal },
    );
    expect(seenSignal?.aborted).toBe(true);
    expect((seenSignal?.reason as Error)?.message).toBe("stop");
  });

  test("supports custom parseError and validates default/custom response shapes", async () => {
    const customErr = new Error("Custom failure");
    const failing = createHttpDataSource({
      fetch: async () => new Response("oops", { status: 500 }),
      buildRequest: () => ({ url: "/boom" }),
      parseError: async () => customErr,
    });
    await expect(
      failing(
        { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
        { signal: new AbortController().signal },
      ),
    ).rejects.toBe(customErr);

    const badDefault = createHttpDataSource({
      fetch: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
      buildRequest: () => ({ url: "/bad" }),
    });
    await expect(
      badDefault(
        { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-HTTP-RESPONSE/);

    const badCustom = createHttpDataSource({
      fetch: async () => new Response("{}", { status: 200 }),
      buildRequest: () => ({ url: "/bad-custom" }),
      parseResponse: () =>
        ({ rows: "nope", total: Number.NaN }) as unknown as {
          rows: object[];
          total: number;
        },
    });
    await expect(
      badCustom(
        { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-HTTP-RESPONSE/);
  });

  test("supports custom capabilities on createHttpDataSource and withDataSourceCapabilities without mutating the source", async () => {
    const base = vi.fn<DataSource<{ id: number }>>(async () => ({
      rows: [{ id: 1 }],
      total: 1,
    }));
    const decorated = withDataSourceCapabilities(base, {
      operators: ["eq", "contains"],
      logicalOperators: ["and"],
      sort: "single",
    });
    expect(decorated).not.toBe(base);
    expect(getDataSourceCapabilities(base)).toBeUndefined();
    expect(getDataSourceCapabilities(decorated)).toEqual({
      operators: ["eq", "contains"],
      logicalOperators: ["and"],
      sort: "single",
    });
    await decorated(
      { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
      { signal: new AbortController().signal },
    );
    expect(base).toHaveBeenCalledTimes(1);

    const httpWithCaps = createHttpDataSource({
      fetch: async () => new Response(JSON.stringify({ rows: [], total: 0 })),
      buildRequest: () => ({ url: "/items" }),
      capabilities: { operators: ["eq"], sort: "none" },
    });
    expect(getDataSourceCapabilities(httpWithCaps)).toEqual({
      operators: ["eq"],
      sort: "none",
    });
  });

  test("default parseError throws ApiProblemError", async () => {
    const source = createHttpDataSource({
      fetch: async () =>
        new Response(
          JSON.stringify({ detail: "Forbidden", error_code: "forbidden", request_id: "r1" }),
          { status: 403 },
        ),
      buildRequest: () => ({ url: "/secret" }),
    });
    await expect(
      source(
        { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
        { signal: new AbortController().signal },
      ),
    ).rejects.toBeInstanceOf(ApiProblemError);
  });
});

describe("createRestDataSource", () => {
  test("supports 0-based/1-based pagination, param/field mapping, sort formats, and response path mapping", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(
        JSON.stringify({
          data: { records: [{ id: 7, full_name: "Ada" }] },
          meta: { total: 42 },
        }),
        { status: 200 },
      );
    });
    const source = createRestDataSource<{ id: number; name: string }>({
      url: "/api/users?tenant=acme&sort=stale#top",
      fetch: fetchMock as unknown as typeof fetch,
      pagination: { pageParam: "p", pageSizeParam: "limit", base: 0 },
      sort: { param: "orderBy", format: "prefix" },
      fieldMap: { userName: "user_name", createdAt: "created_at" },
      allowedFields: ["user_name", "created_at", "status"],
      response: {
        rowsPath: "data.records",
        totalPath: "meta.total",
        mapRow: (row) => ({
          id: Number(row.id),
          name: String(row.full_name),
        }),
      },
    });

    const result = await source(
      {
        pageIndex: 2,
        pageSize: 25,
        sort: [
          { id: "userName", desc: false },
          { id: "createdAt", desc: true },
        ],
        filter: group("and", [
          condition("userName", "eq", "Ada"),
          condition("status", "eq", "active"),
        ]),
      },
      { signal: new AbortController().signal },
    );
    expect(result).toEqual({ rows: [{ id: 7, name: "Ada" }], total: 42 });
    expect(calls[0]).toMatch(/#top$/);
    const params = new URL(calls[0].split("#")[0], "http://localhost")
      .searchParams;
    expect(params.get("tenant")).toBe("acme");
    expect(params.get("p")).toBe("2");
    expect(params.get("limit")).toBe("25");
    expect(params.get("orderBy")).toBe("user_name,-created_at");
    expect(params.get("user_name")).toBe("Ada");
    expect(params.get("status")).toBe("active");

    // Empty sort clears stale sort parameter when param matches.
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 }),
    );
    const clearSort = createRestDataSource({
      url: "/api/users?sort=old:desc&order=desc",
      fetch: fetchMock as unknown as typeof fetch,
      sort: { format: "pair", param: "sort", orderParam: "order" },
    });
    await clearSort(
      { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
      { signal: new AbortController().signal },
    );
    const clearedParams = new URL(
      String(fetchMock.mock.calls[1][0]),
      "http://localhost",
    ).searchParams;
    expect(clearedParams.has("sort")).toBe(false);
    expect(clearedParams.has("order")).toBe(false);
    expect(clearedParams.get("page")).toBe("1");
    expect(clearedParams.get("pageSize")).toBe("10");
  });

  test("supports operatorSuffix, arrayFormat, between, and custom filter/sort serializers", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
      });
    });

    const source = createRestDataSource({
      url: "/api/orders",
      fetch: fetchMock as unknown as typeof fetch,
      pagination: false,
      sort: { format: "repeat", asc: "ASC", desc: "DESC" },
      filter: {
        arrayFormat: "csv",
        operatorSuffix: {
          contains: "_like",
          ge: "_gte",
          le: "_lte",
          notIn: "_nin",
          isNull: "_is_null",
        },
      },
    });
    await source(
      {
        pageIndex: 0,
        pageSize: 10,
        sort: [
          { id: "a", desc: false },
          { id: "b", desc: true },
        ],
        filter: group("and", [
          condition("name", "contains", "foo"),
          condition("tags", "in", ["x", "y"]),
          condition("state", "notIn", ["closed"]),
          condition("amount", "between", [10, 50]),
          condition("deletedAt", "isNull", null),
        ]),
      },
      { signal: new AbortController().signal },
    );
    const params = new URL(calls[0], "http://localhost").searchParams;
    expect(params.has("page")).toBe(false);
    expect(params.getAll("sort")).toEqual(["a:ASC", "b:DESC"]);
    expect(params.get("name_like")).toBe("foo");
    expect(params.get("tags")).toBe("x,y");
    expect(params.get("state_nin")).toBe("closed");
    expect(params.get("amount_gte")).toBe("10");
    expect(params.get("amount_lte")).toBe("50");
    expect(params.get("deletedAt_is_null")).toBe("true");

    const custom = createRestDataSource({
      url: "/api/orders",
      fetch: fetchMock as unknown as typeof fetch,
      sort: {
        serialize: (sort, map) =>
          sort.map((s) => `${map(s.id)}|${s.desc ? "d" : "a"}`).join(","),
      },
      filter: {
        serialize: () => [["q", "custom"], ["q", "second"]],
      },
    });
    await custom(
      {
        pageIndex: 0,
        pageSize: 5,
        sort: [{ id: "id", desc: true }],
        filter: group("or", [
          condition("a", "eq", 1),
          condition("b", "eq", 2),
        ]),
      },
      { signal: new AbortController().signal },
    );
    const customParams = new URL(calls[1], "http://localhost").searchParams;
    expect(customParams.get("sort")).toBe("id|d");
    expect(customParams.getAll("q")).toEqual(["custom", "second"]);
  });

  test("rejects OR, duplicate params, collisions, and unsupported operators with RAC-QUERY-UNSUPPORTED", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 }),
    );
    const base = createRestDataSource({
      url: "/api/users?tenant=acme",
      fetch: fetchMock as unknown as typeof fetch,
    });
    const run = (filter: QueryNode, sort = [] as { id: string; desc: boolean }[]) =>
      base(
        { pageIndex: 0, pageSize: 10, sort, filter },
        { signal: new AbortController().signal },
      );

    // OR group
    await expect(
      run(group("or", [condition("a", "eq", 1), condition("b", "eq", 2)])),
    ).rejects.toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);
    // Duplicate conditions on the same field
    await expect(
      run(group("and", [condition("a", "eq", 1), condition("a", "eq", 2)])),
    ).rejects.toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);
    // Collision with static URL parameter
    await expect(run(condition("tenant", "eq", "other"))).rejects.toThrow(
      /Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/,
    );
    // Collision with reserved pagination parameter
    await expect(run(condition("page", "eq", 2))).rejects.toThrow(
      /Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/,
    );
    // Unsupported operator / null / ignoreCase / empty in
    for (const node of [
      condition("name", "contains", "x"),
      condition("tag", "in", ["a", "b"]),
      condition("tag", "in", []),
      condition("name", "eq", null),
      condition("name", "eq", "alice", true),
      condition("deleted", "isNull", null),
    ]) {
      await expect(run(node)).rejects.toThrow(
        /Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/,
      );
    }
    // Malformed between still uses RAC-QUERY-BETWEEN
    await expect(run(condition("amount", "between", 10))).rejects.toThrow(
      /RAC-QUERY-BETWEEN/,
    );
    // Pair sort rejects multiple fields
    const pairSort = createRestDataSource({
      url: "/api/users",
      sort: { format: "pair" },
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(
      pairSort(
        {
          pageIndex: 0,
          pageSize: 10,
          sort: [
            { id: "a", desc: false },
            { id: "b", desc: true },
          ],
          filter: emptyQuery,
        },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-QUERY-UNSUPPORTED/);
    // Disabled sort rejects non-empty sort
    const noSort = createRestDataSource({
      url: "/api/users",
      sort: false,
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(
      noSort(
        {
          pageIndex: 0,
          pageSize: 10,
          sort: [{ id: "a", desc: false }],
          filter: emptyQuery,
        },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-QUERY-UNSUPPORTED/);
    expect(fetchMock).not.toHaveBeenCalled();

    // CSV item containing comma rejects with RAC-QUERY-VALUE
    const csv = createRestDataSource({
      url: "/api/users",
      filter: { arrayFormat: "csv" },
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(
      csv(
        {
          pageIndex: 0,
          pageSize: 10,
          sort: [],
          filter: condition("tag", "in", ["a,b", "c"]),
        },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-QUERY-VALUE/);

    // Invalid response paths reject with RAC-HTTP-RESPONSE
    const badPath = createRestDataSource({
      url: "/api/users",
      response: { rowsPath: "data.missing", totalPath: "meta.total" },
      fetch: async () => new Response(JSON.stringify({ data: {} }), { status: 200 }),
    });
    await expect(
      badPath(
        { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-HTTP-RESPONSE/);

    const protoPath = createRestDataSource({
      url: "/api/users",
      response: { rowsPath: "__proto__.items" },
      fetch: async () => new Response(JSON.stringify({}), { status: 200 }),
    });
    await expect(
      protoPath(
        { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-HTTP-RESPONSE/);
  });

  test("derives query capabilities from REST options and allows explicit overrides", () => {
    const defaultRest = createRestDataSource({ url: "/api/users" });
    expect(getDataSourceCapabilities(defaultRest)).toEqual({
      operators: ["eq"],
      logicalOperators: ["and"],
      sort: "multi",
    });

    const configuredRest = createRestDataSource({
      url: "/api/users",
      sort: { format: "pair" },
      filter: {
        arrayFormat: "csv",
        operatorSuffix: {
          contains: "_like",
          ge: "_gte",
          le: "_lte",
          notIn: "_nin",
          isNull: "_null",
        },
      },
    });
    expect(getDataSourceCapabilities(configuredRest)).toEqual({
      operators: ["eq", "ge", "le", "contains", "in", "notIn", "between", "isNull"],
      logicalOperators: ["and"],
      sort: "single",
    });

    // Partial between (only ge) and notIn without arrayFormat are not advertised.
    const partialRest = createRestDataSource({
      url: "/api/users",
      sort: false,
      filter: {
        operatorSuffix: { ge: "_gte", notIn: "_nin" },
      },
    });
    expect(getDataSourceCapabilities(partialRest)).toEqual({
      operators: ["eq", "ge"],
      logicalOperators: ["and"],
      sort: "none",
    });

    // Custom filter.serialize does not artificially restrict operators/groups.
    const customFilterRest = createRestDataSource({
      url: "/api/users",
      sort: { format: "pair", serialize: () => "custom" },
      filter: { serialize: () => ({ q: "1" }) },
    });
    expect(getDataSourceCapabilities(customFilterRest)).toEqual({
      sort: "multi",
    });

    const overridden = createRestDataSource({
      url: "/api/users",
      filter: { serialize: () => ({ q: "1" }) },
      capabilities: { operators: ["eq", "contains"], logicalOperators: ["and"] },
    });
    expect(getDataSourceCapabilities(overridden)).toEqual({
      operators: ["eq", "contains"],
      logicalOperators: ["and"],
      sort: "multi",
    });
  });

  test("rejects colliding or invalid built-in pagination/sort/pair order params at creation time", async () => {
    expect(() =>
      createRestDataSource({
        url: "/api/users",
        pagination: { pageParam: "p", pageSizeParam: "p" },
      }),
    ).toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

    expect(() =>
      createRestDataSource({
        url: "/api/users",
        pagination: { pageParam: "sort" },
      }),
    ).toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

    expect(() =>
      createRestDataSource({
        url: "/api/users",
        sort: { param: "pageSize" },
      }),
    ).toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

    expect(() =>
      createRestDataSource({
        url: "/api/users",
        sort: { format: "pair", param: "order", orderParam: "order" },
      }),
    ).toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

    expect(() =>
      createRestDataSource({
        url: "/api/users",
        pagination: { pageParam: "order" },
        sort: { format: "pair" },
      }),
    ).toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

    expect(() =>
      createRestDataSource({
        url: "/api/users",
        sort: { format: "pair", orderParam: "pageSize" },
      }),
    ).toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

    expect(() =>
      createRestDataSource({
        url: "/api/users",
        pagination: { pageParam: "" },
      }),
    ).toThrow(/Fix:[\s\S]*RAC-QUERY-FIELD/);

    // Disabled pagination/sort or non-pair sort do not reserve unused parameter names.
    expect(() =>
      createRestDataSource({
        url: "/api/users",
        pagination: false,
        sort: { param: "page" },
      }),
    ).not.toThrow();
    expect(() =>
      createRestDataSource({
        url: "/api/users",
        pagination: { pageParam: "sort" },
        sort: false,
      }),
    ).not.toThrow();
    expect(() =>
      createRestDataSource({
        url: "/api/users",
        pagination: { pageParam: "order" },
        sort: { format: "colon" },
      }),
    ).not.toThrow();

    // sort.serialize returning a pagination parameter name is rejected at request time.
    const collidingSortSerialize = createRestDataSource({
      url: "/api/users",
      sort: { serialize: () => [["page", "asc"]] },
      fetch: async () => new Response(JSON.stringify({ items: [], total: 0 })),
    });
    await expect(
      collidingSortSerialize(
        {
          pageIndex: 0,
          pageSize: 10,
          sort: [{ id: "name", desc: false }],
          filter: emptyQuery,
        },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);
  });

  test("rejects empty OR groups (including nested) while preserving empty AND groups", async () => {
    const calls: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return new Response(JSON.stringify({ items: [], total: 0 }), {
        status: 200,
      });
    });
    const source = createRestDataSource({
      url: "/api/users",
      fetch: fetchMock as unknown as typeof fetch,
    });
    const run = (filter: QueryNode) =>
      source(
        { pageIndex: 0, pageSize: 10, sort: [], filter },
        { signal: new AbortController().signal },
      );

    // Empty AND (root, nested, and combined with a condition) is preserved.
    await run(group("and", []));
    await run(group("and", [group("and", [])]));
    await run(group("and", [group("and", []), condition("status", "eq", "active")]));
    expect(calls).toHaveLength(3);
    expect(new URL(calls[0], "http://localhost").searchParams.toString()).toBe(
      "page=1&pageSize=10",
    );
    expect(new URL(calls[1], "http://localhost").searchParams.toString()).toBe(
      "page=1&pageSize=10",
    );
    expect(new URL(calls[2], "http://localhost").searchParams.get("status")).toBe(
      "active",
    );

    // Empty OR and nested empty OR must never silently relax to match-all.
    for (const badFilter of [
      group("or", []),
      group("and", [group("or", [])]),
      group("and", [group("or", []), condition("status", "eq", "active")]),
      group("and", [group("and", [group("or", [])])]),
      group("or", [group("or", [])]),
      group("or", [condition("status", "eq", undefined)]),
      group("or", [group("and", [])]),
      group("or", [group("and", []), condition("status", "eq", "active")]),
    ]) {
      await expect(run(badFilter)).rejects.toThrow(
        /Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/,
      );
    }
    expect(calls).toHaveLength(3);
  });

  test("enforces fieldMap (own keys) and allowedFields", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ items: [], total: 0 }), { status: 200 }),
    );
    const source = createRestDataSource({
      url: "/api/users",
      fieldMap: { keyword: "q" },
      allowedFields: ["q"],
      fetch: fetchMock as unknown as typeof fetch,
    });
    await expect(
      source(
        {
          pageIndex: 0,
          pageSize: 10,
          sort: [],
          filter: condition("__proto__", "eq", "x"),
        },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-QUERY-FIELD/);
  });
});

describe("createJsonDataSource", () => {
  test("POSTs the complete nested query tree with fieldMap and preserves custom Content-Type", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(
        JSON.stringify({ result: { rows: [{ id: "1" }], count: 15 } }),
        { status: 200 },
      ),
    );
    const source = createJsonDataSource<{ id: string }>({
      url: "/api/orders/search",
      fetch: fetchMock as unknown as typeof fetch,
      pageBase: 1,
      body: { tenant: "acme" },
      fieldMap: { customer: "customer_name", created: "created_at" },
      allowedFields: ["customer_name", "created_at", "paid"],
      headers: { "Content-Type": "application/vnd.api+json", "X-App": "demo" },
      response: { rowsPath: "result.rows", totalPath: "result.count" },
    });
    const filter: QueryNode = group("and", [
      group("or", [
        condition("customer", "contains", "Ada", true),
        condition("created", "in", ["2026-01-01", "2026-01-02"]),
      ]),
      condition("paid", "eq", null),
    ]);
    const result = await source(
      {
        pageIndex: 1,
        pageSize: 20,
        sort: [{ id: "created", desc: true }],
        filter,
      },
      { signal: new AbortController().signal },
    );
    expect(result).toEqual({ rows: [{ id: "1" }], total: 15 });
    // Caller AST is not mutated.
    expect(
      filter.kind === "group" &&
        filter.children[0].kind === "group" &&
        filter.children[0].children[0].kind === "condition" &&
        filter.children[0].children[0].field,
    ).toBe("customer");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/orders/search");
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBe("application/vnd.api+json");
    expect(headers.get("X-App")).toBe("demo");
    expect(JSON.parse(String(init?.body))).toEqual({
      tenant: "acme",
      pageIndex: 2,
      pageSize: 20,
      sort: [{ id: "created_at", desc: true }],
      filter: {
        kind: "group",
        operator: "and",
        children: [
          {
            kind: "group",
            operator: "or",
            children: [
              {
                kind: "condition",
                field: "customer_name",
                operator: "contains",
                value: "Ada",
                ignoreCase: true,
              },
              {
                kind: "condition",
                field: "created_at",
                operator: "in",
                value: ["2026-01-01", "2026-01-02"],
              },
            ],
          },
          {
            kind: "condition",
            field: "paid",
            operator: "eq",
            value: null,
          },
        ],
      },
    });
  });

  test("sets default Content-Type, supports buildBody, and enforces allowedFields", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ rows: [], total: 0 }), { status: 200 }),
    );
    const source = createJsonDataSource({
      url: "/api/search",
      fetch: fetchMock as unknown as typeof fetch,
      allowedFields: ["name"],
      buildBody: (q) => ({ query: q.filter, page: q.pageIndex }),
    });
    await source(
      {
        pageIndex: 0,
        pageSize: 10,
        sort: [],
        filter: condition("name", "eq", "Ada"),
      },
      { signal: new AbortController().signal },
    );
    const headers = new Headers(fetchMock.mock.calls[0][1]?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toEqual({
      query: { kind: "condition", field: "name", operator: "eq", value: "Ada" },
      page: 0,
    });

    await expect(
      source(
        {
          pageIndex: 0,
          pageSize: 10,
          sort: [],
          filter: condition("secret", "eq", "nope"),
        },
        { signal: new AbortController().signal },
      ),
    ).rejects.toThrow(/RAC-QUERY-FIELD/);
  });

  test("normalizes JSON POST query tree: drops undefined array items, preserves explicit null, rejects non-finite numbers and invalid Dates, and normalizes open between bounds", async () => {
    const bodies: unknown[] = [];
    const fetchMock = vi.fn(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ rows: [], total: 0 }), {
          status: 200,
        });
      },
    );
    const source = createJsonDataSource({
      url: "/api/orders/search",
      fetch: fetchMock as unknown as typeof fetch,
    });
    const run = (filter: QueryNode) =>
      source(
        { pageIndex: 0, pageSize: 10, sort: [], filter },
        { signal: new AbortController().signal },
      );

    const sparse = new Array<unknown>(3);
    sparse[1] = "keep";
    sparse[2] = null;
    const validDate = new Date("2026-03-15T10:20:30.000Z");

    await run(
      group("and", [
        condition("tags", "in", [undefined, "a", null, undefined, "b"]),
        condition("sparse", "notIn", sparse),
        condition("onlyUndef", "in", [undefined]),
        condition("nullable", "eq", null),
        condition("unsetScalar", "eq", undefined),
        condition("deletedAt", "isNull", undefined),
        condition("openLeft", "between", [undefined, "2026-01-31"]),
        condition("openRight", "between", [0, ""]),
        condition("fullyOpen", "between", [null, ""]),
        condition("createdAt", "ge", validDate),
      ]),
    );

    expect(bodies[0]).toEqual({
      pageIndex: 0,
      pageSize: 10,
      sort: [],
      filter: {
        kind: "group",
        operator: "and",
        children: [
          { kind: "condition", field: "tags", operator: "in", value: ["a", null, "b"] },
          { kind: "condition", field: "sparse", operator: "notIn", value: ["keep", null] },
          { kind: "condition", field: "onlyUndef", operator: "in", value: [] },
          { kind: "condition", field: "nullable", operator: "eq", value: null },
          { kind: "condition", field: "deletedAt", operator: "isNull", value: null },
          { kind: "condition", field: "openLeft", operator: "between", value: [null, "2026-01-31"] },
          { kind: "condition", field: "openRight", operator: "between", value: [0, null] },
          {
            kind: "condition",
            field: "createdAt",
            operator: "ge",
            value: "2026-03-15T10:20:30.000Z",
          },
        ],
      },
    });

    // Root fully-open between collapses to emptyQuery.
    await run(condition("amount", "between", [undefined, ""]));
    expect(bodies[1]).toEqual({
      pageIndex: 0,
      pageSize: 10,
      sort: [],
      filter: emptyQuery,
    });

    // Reject non-finite numbers, invalid Dates, non-scalar objects, and non-array in/notIn.
    for (const bad of [
      condition("amount", "eq", Number.NaN),
      condition("amount", "gt", Number.POSITIVE_INFINITY),
      condition("amount", "lt", Number.NEGATIVE_INFINITY),
      condition("createdAt", "eq", new Date("invalid")),
      condition("tags", "in", ["ok", Number.NaN]),
      condition("tags", "notIn", [new Date(Number.NaN)]),
      condition("amount", "between", [Number.NaN, 10]),
      condition("amount", "between", [10, Number.POSITIVE_INFINITY]),
      condition("createdAt", "between", [new Date("bad"), null]),
      condition("meta", "eq", { nested: true }),
      condition("tags", "in", "not-an-array"),
    ]) {
      await expect(run(bad)).rejects.toThrow(/Fix:[\s\S]*RAC-QUERY-VALUE/);
    }

    // Reject malformed between shape with RAC-QUERY-BETWEEN.
    await expect(run(condition("amount", "between", [10]))).rejects.toThrow(
      /Fix:[\s\S]*RAC-QUERY-BETWEEN/,
    );
    expect(bodies).toHaveLength(2);
  });
});

test("REST preflight agrees with serialization without fetching or resolving headers", async () => {
  const fetch = vi.fn(async () => Response.json({ rows: [], total: 0 }));
  const headers = vi.fn(() => ({}));
  const source = createRestDataSource({ url: "/orders", fetch, headers });
  const base = { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery };
  expect(withDataSourceCapabilities(source, {}).explain(base)).toEqual({
    supported: true,
  });
  expect(headers).not.toHaveBeenCalled();
  const eq = condition("name", "eq", "A");
  for (const filter of [
    group("and", [eq, eq]),
    group("or", [eq, condition("id", "eq", 2)]),
    condition("name", "eq", "A", true),
    condition("page", "eq", 2),
  ]) {
    const query = { ...base, filter };
    const before = headers.mock.calls.length;
    const plan = source.explain(query);
    expect(headers).toHaveBeenCalledTimes(before);
    if (plan.supported) throw new Error("expected unsupported query");
    expect(plan.error.code).toBe("RAC-QUERY-UNSUPPORTED");
    await expect(
      source(query, { signal: new AbortController().signal }),
    ).rejects.toMatchObject({ message: plan.error.message });
  }
  expect(fetch).not.toHaveBeenCalled();
});

test("REST preflight propagates unexpected serializer errors", () => {
  const source = createRestDataSource({
    url: "/orders",
    filter: {
      serialize: () => {
        throw new Error("custom failure");
      },
    },
  });
  expect(() =>
    source.explain({
      pageIndex: 0,
      pageSize: 10,
      sort: [],
      filter: emptyQuery,
    }),
  ).toThrow("custom failure");
});
