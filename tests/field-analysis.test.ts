import { expect, test, vi } from "vitest";
import { analyzeFields, type Field } from "../src";

test("reports all field locations without mounting, logging or calling application code", () => {
  const callback = vi.fn(() => {
    throw Error("must not run");
  });
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    const issues = analyzeFields(
      [
        {
          name: "category",
          type: "select",
          options: callback,
          hidden: callback,
        },
        { name: "category", type: "select", options: [] },
        {
          name: "when",
          type: "daterange",
          defaultValue: "bad",
          search: { match: "between" },
        },
        { name: "custom", type: "custom" },
        { name: "amount", type: "integer", min: 10, max: 0 },
        { name: "lookup", type: "custom", component: "constructor" },
        { name: "q", search: { searchFields: ["title", "typo"] } },
        { name: "empty", search: { searchFields: [] } },
      ],
      {
        components: {},
        searchKeys: ["category", "when", "custom", "amount", "lookup", "title"],
      },
    );
    expect(issues.map(({ index, code }) => [index, code])).toEqual([
      [1, "RAC-FIELD-DUPLICATE"],
      [1, "RAC-FIELD-OPTIONS"],
      [2, "RAC-FIELD-RANGE"],
      [2, "RAC-FIELD-BETWEEN"],
      [3, "RAC-FIELD-CUSTOM"],
      [4, "RAC-FIELD-BOUNDS"],
      [5, "RAC-FIELD-COMPONENT"],
      [6, "RAC-FIELD-SEARCH-TARGET"],
      [7, "RAC-FIELD-SEARCH-TARGET"],
    ]);
    expect(issues[0].severity).toBe("error");
    expect(issues[1].severity).toBe("warning");
    expect(issues[7].name).toBe("q");
    expect(issues[7].message).toContain("typo");
    for (const issue of issues) {
      expect(issue.message).toContain("Fix: " + issue.fix);
      expect(issue.message).toContain("#" + issue.code.toLowerCase());
    }
    expect(callback).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  } finally {
    warn.mockRestore();
    error.mockRestore();
  }
});
test("typed fields, runtime values, remote choices and explicitly registered controls", () => {
  type Row = { range: [string, string]; name: string; status: string };
  const fields: Field<Row>[] = [
    { type: "title", label: "Basic" },
    { type: "title", label: "More" },
    { name: "range", type: "daterange" },
    { name: "name", type: "custom", component: "username" },
    {
      name: "status",
      type: "select",
      loadOptions: async () => ({ options: [] }),
    },
  ];
  expect(analyzeFields(fields)).toEqual([]);
  expect(
    analyzeFields(fields, {
      components: { username: () => null },
      values: { range: ["a", "b"] },
    }),
  ).toEqual([]);
  expect(
    analyzeFields(fields, { values: { range: "bad" } }).map((d) => d.code),
  ).toEqual(["RAC-FIELD-RANGE"]);
});
test.each(["auto-select", "select-v2", "virtual-select"])(
  "warns that %s is a deprecated alias of select",
  (type) => {
    const issues = analyzeFields([
      { name: "status", type, options: [{ value: 1, label: "One" }] },
    ]);
    expect(issues).toEqual([
      expect.objectContaining({
        index: 0,
        name: "status",
        code: "RAC-FIELD-DEPRECATED",
        severity: "warning",
      }),
    ]);
    expect(issues[0].problem).toContain(`type="${type}"`);
    expect(issues[0].fix).toContain('type: "select"');
  },
);
test("checks query keys only when supplied and respects explicit targets and renderer precedence", () => {
  expect(
    analyzeFields(
      [
        { name: "derived", component: "missing", render: () => null },
        { name: "amount", type: "float", min: 0, max: 0 },
      ],
      { components: {} },
    ),
  ).toEqual([]);
  expect(
    analyzeFields(
      [{ name: "q", search: { searchFields: ["first", "last"] } }],
      { searchKeys: ["first", "last"] },
    ),
  ).toEqual([]);
  expect(analyzeFields([{ name: "q" }], { searchKeys: [] })[0].code).toBe(
    "RAC-FIELD-SEARCH-TARGET",
  );
});
