import { limitResult } from "../packages/devtools/src/client";

import { test, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { createRef } from "react";
import { AutoFocus } from "../src/components/AutoFocus";
import { AutoForm, type AutoFormHandle } from "../src/components/AutoForm";
import { AutoTable, type AutoTableHandle } from "../src/components/AutoTable";
import { useAutoDialog } from "../src/components/AutoDialog";
import { defaults, unsafeField } from "../src/core/config";
import { serializeRsql, buildQuery } from "../src/core/query";
import {
  analyzeFields,
  createJsonDataSource,
  createRestDataSource,
  serializeZmApiRsql,
} from "../src";
import { createHttpDataSource } from "../src/adapters/http";
import { copyText, fetchExportRows } from "../src/components/AutoTable/export";
import { RacError } from "../src/core/errors";
import { resetDevChecks } from "../src/core/dev";
import { emptyQuery } from "../src/core/query";

afterEach(() => {
  resetDevChecks();
  document.documentElement.style.setProperty("--auto-text", "#202e29");
  vi.restoreAllMocks();
});

test("duplicate fields and unsafe RSQL name the code and the fix", () => {
  expect(() => defaults([{ name: "x" }, { name: "x" }], {})).toThrow(
    /"x"[\s\S]*RAC-FIELD-DUPLICATE/,
  );
  expect(() =>
    serializeRsql({
      kind: "condition",
      field: "a b",
      operator: "eq",
      value: 1,
    }),
  ).toThrow(/a b[\s\S]*RAC-QUERY-FIELD/);
});

test("invalid zm_api RSQL values name RAC-QUERY-VALUE and the fix", () => {
  expect(() =>
    serializeZmApiRsql({
      kind: "condition",
      field: "amount",
      operator: "eq",
      value: Number.NaN,
    }),
  ).toThrow(
    new RacError(
      "serializeZmApiRsql",
      "RAC-QUERY-VALUE",
      'field "amount" value (non-finite number) cannot be serialized as finite number.',
      "Pass a finite value matching the field type. Use isNull or isNotNull for SQL NULL, omit empty selections, and pass valid [from, to] bounds for between.",
    ),
  );
});

test("REST unsupported queries name RAC-QUERY-UNSUPPORTED and HTTP responses name RAC-HTTP-RESPONSE", async () => {
  const rest = createRestDataSource({
    url: "/items",
    fetch: async () => new Response(JSON.stringify({ items: [], total: 0 })),
  });
  await expect(
    rest(
      {
        pageIndex: 0,
        pageSize: 10,
        sort: [],
        filter: {
          kind: "group",
          operator: "or",
          children: [
            { kind: "condition", field: "a", operator: "eq", value: 1 },
            { kind: "condition", field: "b", operator: "eq", value: 2 },
          ],
        },
      },
      { signal: new AbortController().signal },
    ),
  ).rejects.toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

  await expect(
    rest(
      {
        pageIndex: 0,
        pageSize: 10,
        sort: [],
        filter: { kind: "group", operator: "or", children: [] },
      },
      { signal: new AbortController().signal },
    ),
  ).rejects.toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

  expect(() =>
    createRestDataSource({
      url: "/items",
      pagination: { pageParam: "sort" },
    }),
  ).toThrow(/Fix:[\s\S]*RAC-QUERY-UNSUPPORTED/);

  const json = createJsonDataSource({
    url: "/items/search",
    fetch: async () => new Response(JSON.stringify({ rows: [], total: 0 })),
  });
  await expect(
    json(
      {
        pageIndex: 0,
        pageSize: 10,
        sort: [],
        filter: { kind: "condition", field: "amount", operator: "eq", value: Number.NaN },
      },
      { signal: new AbortController().signal },
    ),
  ).rejects.toThrow(/Fix:[\s\S]*RAC-QUERY-VALUE/);
  await expect(
    json(
      {
        pageIndex: 0,
        pageSize: 10,
        sort: [],
        filter: { kind: "condition", field: "amount", operator: "between", value: 10 },
      },
      { signal: new AbortController().signal },
    ),
  ).rejects.toThrow(/Fix:[\s\S]*RAC-QUERY-BETWEEN/);

  const http = createHttpDataSource({
    buildRequest: () => ({ url: "/items" }),
    fetch: async () => new Response("not-json", { status: 200 }),
  });
  await expect(
    http(
      { pageIndex: 0, pageSize: 10, sort: [], filter: emptyQuery },
      { signal: new AbortController().signal },
    ),
  ).rejects.toThrow(/Fix:[\s\S]*RAC-HTTP-RESPONSE/);
});

test("unsafeField still warns when select has no options", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  render(
    <AutoForm
      fields={[
        unsafeField<{ status: string }>({ name: "status", type: "select" }),
      ]}
    />,
  );
  expect(warn.mock.calls.flat().join("\n")).toContain("RAC-FIELD-OPTIONS");
  expect(warn.mock.calls.flat().join("\n")).toContain("Fix:");
});

test("uncontrolled AutoForm warns RAC-FIELD-RANGE from live values, not only defaults", async () => {
  resetDevChecks();
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const ref = createRef<AutoFormHandle<{ range: [string, string] }>>();
  render(
    <AutoForm
      ref={ref}
      fields={[
        {
          name: "range",
          label: "Range",
          type: "daterange",
          defaultValue: ["", ""],
        },
      ]}
    />,
  );
  // A host patching a scalar into an uncontrolled form used to go unnoticed
  // because the dev check only received `value`, which is undefined here.
  ref.current!.setValue("range", "2024-01-01" as never);
  await waitFor(() =>
    expect(warn.mock.calls.flat().join("\n")).toContain("RAC-FIELD-RANGE"),
  );
  warn.mockRestore();
});

test("duplicate row keys and a missing stylesheet warn with a fix", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  document.documentElement.style.removeProperty("--auto-text");
  resetDevChecks();
  render(
    <AutoTable
      id=""
      rowKey="id"
      data={[
        { id: "1", name: "a" },
        { id: "1", name: "b" },
      ]}
      columns={[{ key: "name", label: "Name" }]}
    />,
  );
  await waitFor(() => {
    const text = warn.mock.calls.flat().join("\n");
    expect(text).toContain("RAC-TABLE-ROWID");
    expect(text).toContain("RAC-TABLE-ID");
    expect(text).toContain("RAC-CSS-MISSING");
  });
});

test("xlsx export without an adapter keeps the translated status and the English error", async () => {
  const ref = createRef<AutoTableHandle<{ id: string }>>();
  render(
    <AutoTable
      ref={ref}
      id="people"
      rowKey="id"
      data={[{ id: "1" }]}
      columns={[{ key: "id" }]}
    />,
  );
  await ref.current!.export("xlsx");
  expect(
    await screen.findByText("Configure the XLSX export adapter"),
  ).toBeVisible();
  const error = new RacError(
    "AutoTable",
    "RAC-TABLE-XLSX",
    'export(format="xlsx") requires an XLSX adapter.',
    "pass exportXlsx",
    "Configure the XLSX export adapter",
  );
  expect(error.message).toContain("RAC-TABLE-XLSX");
  expect(error.message).toContain("exportXlsx");
});

test("a short remote page aborts export with RAC-TABLE-EXPORT-PAGE", async () => {
  await expect(
    fetchExportRows(
      async () => ({ rows: [], total: 4 }),
      {
        pageIndex: 0,
        pageSize: 2,
        sort: [],
        filter: emptyQuery,
      },
      new AbortController().signal,
    ),
  ).rejects.toThrow(/RAC-TABLE-EXPORT-PAGE/);
});

test("useAutoDialog outside the provider names the fix", () => {
  function Probe() {
    useAutoDialog();
    return null;
  }
  expect(() => render(<Probe />)).toThrow(
    /AutoDialogProvider[\s\S]*RAC-DIALOG-PROVIDER/,
  );
});

test("match between warns when the value is a scalar", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  buildQuery({ amount: 5 }, [{ name: "amount", search: { match: "between" } }]);
  expect(warn.mock.calls.flat().join("\n")).toContain("RAC-FIELD-BETWEEN");
  expect(warn.mock.calls.flat().join("\n")).toContain(
    "Fix: Store [from, to] on this field. Use null for an open bound. Scalar values do not match rows and serializeRsql rejects them.",
  );
});

test("invalid AutoFocus selectors throw a synchronous RacError with the repair contract", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    expect(() => render(<AutoFocus target="[" />)).toThrow(
      new RacError(
        "AutoFocus",
        "RAC-FOCUS-TARGET",
        'Invalid target selector "[".',
        "Pass a valid CSS selector or a DOM ref to AutoFocus target.",
      ),
    );
  } finally {
    error.mockRestore();
  }
});

test("malformed between values name the repair instead of throwing an iterable error", () => {
  expect(() =>
    serializeRsql({
      kind: "condition",
      field: "amount",
      operator: "between",
      value: 5,
    }),
  ).toThrow(
    new RacError(
      "serializeRsql",
      "RAC-QUERY-BETWEEN",
      'field "amount" has match="between" with number; a between condition needs a two-item [from, to] array.',
      "Store [from, to] (either side may be null for an open range) on this field, or clear the value so the condition is omitted from the query.",
    ),
  );
});

test("oversized DevTools output states that the action already ran", () => {
  expect(
    limitResult({ id: "result", ok: true, data: "x".repeat(524288) }),
  ).toEqual({
    id: "result",
    ok: false,
    data: undefined,
    error: {
      code: "RAC-DEVTOOLS-RESULT",
      problem:
        "The command result exceeded 524288 UTF-8 bytes and was not delivered; the action itself already ran.",
      fix: "Narrow the command output (fewer elements, a smaller eval return) and inspect again.",
    },
  });
});

test("unserializable DevTools output reports a safe repair without replaying", () => {
  expect(limitResult({ id: "result", ok: true, data: 1n })).toEqual({
    id: "result",
    ok: false,
    error: {
      code: "RAC-DEVTOOLS-RESULT",
      problem:
        "The command result could not be serialized as JSON; the action itself already ran.",
      fix: "Return JSON-compatible data without cycles or BigInt values, and inspect again before retrying a mutation.",
    },
  });
});
test("copyText reports a missing Clipboard API instead of throwing", async () => {
  // Plain-HTTP LAN origins expose no navigator.clipboard; the copy actions
  // must surface a message rather than fail with a TypeError.
  const own = Object.getOwnPropertyDescriptor(navigator, "clipboard");
  Object.defineProperty(navigator, "clipboard", {
    value: undefined,
    configurable: true,
  });
  try {
    await expect(copyText("x")).resolves.toBe(false);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => {} },
      configurable: true,
    });
    await expect(copyText("x")).resolves.toBe(true);
  } finally {
    if (own) Object.defineProperty(navigator, "clipboard", own);
    else delete (navigator as { clipboard?: unknown }).clipboard;
  }
});

test("static field diagnostics include stable repairs and documentation anchors", () => {
  const diagnostics = analyzeFields(
    [
      { name: "count", type: "integer", min: 5, max: 2 },
      { name: "user", component: "missing" },
      { name: "q", search: { searchFields: [] } },
    ],
    { components: {} },
  );
  expect(diagnostics.map((d) => d.message.split("\n").slice(0, 3))).toEqual([
    [
      "[FieldSchema] fields[0] has min 5 greater than max 2.",
      "Fix: Set min to a value less than or equal to max.",
      "Code: RAC-FIELD-BOUNDS",
    ],
    [
      '[FieldSchema] fields[1] references unregistered component "missing".',
      "Fix: Register the component in AutoConfigProvider config.fields or correct the component key.",
      "Code: RAC-FIELD-COMPONENT",
    ],
    [
      "[FieldSchema] fields[2] has an empty search.searchFields list.",
      "Fix: Provide at least one query key or omit searchFields to use the field name.",
      "Code: RAC-FIELD-SEARCH-TARGET",
    ],
  ]);
  for (const entry of diagnostics)
    expect(entry.message).toMatch("docs/errors.md#" + entry.code.toLowerCase());
});
