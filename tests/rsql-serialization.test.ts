import { test, expect } from "vitest";
import {
  buildQuery,
  isQueryNode,
  serializeRsql,
  type QueryNode,
} from "../src/core/query";
import { serializeZmApiRsql } from "../src/adapters/zmApi";
import type { MatchOperator } from "../src/core/types";

const condition = (
  field: string,
  operator: MatchOperator,
  value: unknown,
  ignoreCase?: boolean,
): QueryNode => ({ kind: "condition", field, operator, value, ignoreCase });

const group = (operator: "and" | "or", children: QueryNode[]): QueryNode => ({
  kind: "group",
  operator,
  children,
});

test("generic serializeRsql operator matrix keeps HEAD default behavior", () => {
  expect(serializeRsql(condition("name", "eq", "Alice"))).toBe('name=="Alice"');
  expect(serializeRsql(condition("user.name", "eq", "Alice"))).toBe(
    'user.name=="Alice"',
  );
  expect(serializeRsql(condition("count", "eq", 0))).toBe("count==0");
  expect(serializeRsql(condition("active", "eq", false))).toBe("active==false");
  expect(serializeRsql(condition("deleted", "isNull", undefined))).toBe(
    "deleted==null",
  );
  expect(serializeRsql(condition("tag", "in", ["a", "b"]))).toBe(
    'tag=in=("a","b")',
  );
  expect(serializeRsql(condition("tag", "in", [null]))).toBe("tag=in=(null)");
  expect(
    serializeRsql(condition("birthday", "in", ["2026-01-01", "2026-01-02"])),
  ).toBe('birthday=in=("2026-01-01","2026-01-02")');
  expect(serializeRsql(condition("amount", "between", [1, 3]))).toBe(
    "(amount=ge=1;amount=le=3)",
  );
  expect(serializeRsql(condition("name", "contains", "Ali"))).toBe(
    'name=like="Ali"',
  );
  expect(serializeRsql(condition("name", "contains", "Ali", true))).toBe(
    'name=ilike="Ali"',
  );
  expect(serializeRsql(condition("name", "eq", 'a";b\\c'))).toBe(
    'name=="a\\";b\\\\c"',
  );
});

test("generic serializeRsql groups nest and buildQuery serializes end to end", () => {
  expect(
    serializeRsql(
      group("and", [condition("a", "eq", 1), condition("b", "eq", 2)]),
    ),
  ).toBe("(a==1;b==2)");
  expect(
    serializeRsql(
      group("or", [condition("a", "eq", 1), condition("b", "eq", 2)]),
    ),
  ).toBe("(a==1,b==2)");
  expect(serializeRsql(group("and", [condition("a", "eq", 1)]))).toBe("a==1");
  expect(serializeRsql(group("and", []))).toBe("");
  expect(
    serializeRsql(group("and", [group("or", []), condition("b", "eq", 2)])),
  ).toBe("b==2");

  const q = buildQuery({ term: "al", region: ["Shanghai", "Hangzhou"] }, [
    {
      name: "term",
      search: {
        match: "contains",
        ignoreCase: true,
        searchFields: ["name", "owner"],
      },
    },
    { name: "region" },
  ]);
  expect(serializeRsql(q)).toBe(
    '((name=ilike="al",owner=ilike="al");region=in=("Shanghai","Hangzhou"))',
  );
});

test("serializeZmApiRsql operator matrix uses zm_api dialect", () => {
  expect(serializeZmApiRsql(condition("name", "eq", "Alice"))).toBe(
    'name=="Alice"',
  );
  expect(serializeZmApiRsql(condition("count", "eq", 0))).toBe("count==0");
  expect(serializeZmApiRsql(condition("active", "eq", false))).toBe(
    "active==false",
  );
  expect(serializeZmApiRsql(condition("deleted", "isNull", undefined))).toBe(
    "deleted==null",
  );
  expect(serializeZmApiRsql(condition("tag", "in", ["a", "b"]))).toBe(
    'tag=in=("a","b")',
  );
  expect(serializeZmApiRsql(condition("amount", "between", [1, 3]))).toBe(
    "(amount=ge=1;amount=le=3)",
  );
  expect(serializeZmApiRsql(condition("name", "contains", "Ali"))).toBe(
    'name=="%Ali%"',
  );
  expect(serializeZmApiRsql(condition("name", "contains", "Ali", true))).toBe(
    'name=="~Ali~"',
  );
});

test("serializeZmApiRsql preserves zero/false and quotes negative numbers", () => {
  expect(serializeZmApiRsql(condition("id", "ne", 0))).toBe("id!=0");
  expect(serializeZmApiRsql(condition("enabled", "ne", false))).toBe(
    "enabled!=false",
  );
  expect(serializeZmApiRsql(condition("id", "ne", -5))).toBe('id!="-5"');
  expect(serializeZmApiRsql(condition("id", "ne", -5))).not.toBe("id!=-5");
  expect(
    serializeZmApiRsql(condition("price", "ne", -12.5), {
      fieldTypes: { price: "number" },
    }),
  ).toBe('price!="-12.5"');
  expect(
    serializeZmApiRsql(condition("price", "le", "12.50"), {
      fieldTypes: { price: "number" },
    }),
  ).toBe("price=le=12.50");
});

test("buildQuery keeps zero/false and skips incomplete numeric text", () => {
  expect(
    serializeZmApiRsql(
      buildQuery({ count: 0, active: false }, [
        { name: "count", type: "integer" },
        { name: "active", type: "switch" },
      ]),
    ),
  ).toBe("(count==0;active==false)");
  const partial = buildQuery({ price: "-" }, [
    { name: "price", type: "float" },
  ]);
  expect(serializeZmApiRsql(partial)).toBe("");
  const halfRange = buildQuery({ price: ["-", "12.50"] }, [
    { name: "price", type: "float", search: { match: "between" } },
  ]);
  expect(serializeZmApiRsql(halfRange)).toBe('price=le="12.50"');
  expect(
    serializeZmApiRsql(halfRange, { fieldTypes: { price: "number" } }),
  ).toBe("price=le=12.50");
  const emptyNumericRange = buildQuery({ price: ["-", "abc"] }, [
    { name: "price", type: "float", search: { match: "between" } },
  ]);
  expect(emptyNumericRange).toEqual({
    kind: "group",
    operator: "and",
    children: [],
  });
});

test("serializeZmApiRsql expands scientific notation and formats datetime timestamps", () => {
  expect(
    serializeZmApiRsql(condition("price", "lt", 1e-7), {
      fieldTypes: { price: "number" },
    }),
  ).toBe("price=lt=0.0000001");
  expect(
    serializeZmApiRsql(condition("price", "eq", 1.5e-7), {
      fieldTypes: { price: "number" },
    }),
  ).toBe("price==0.00000015");
  expect(serializeZmApiRsql(condition("price", "le", 1e21))).toBe(
    "price=le=1000000000000000000000",
  );
  expect(
    serializeZmApiRsql(condition("price", "eq", -1e-7), {
      fieldTypes: { price: "number" },
    }),
  ).toBe('price=="-0.0000001"');

  const negTs = -1000;
  const negDate = new Date(negTs);
  const pad = (n: number) => String(n).padStart(2, "0");
  const expectedNeg = `${negDate.getFullYear()}-${pad(negDate.getMonth() + 1)}-${pad(negDate.getDate())} ${pad(negDate.getHours())}:${pad(negDate.getMinutes())}:${pad(negDate.getSeconds())}`;
  expect(
    serializeZmApiRsql(condition("created_at", "ge", negTs), {
      fieldTypes: { created_at: "datetime" },
    }),
  ).toBe(`created_at=ge="${expectedNeg}"`);

  const smallTs = 1000;
  const smallDate = new Date(smallTs);
  const expectedSmall = `${smallDate.getFullYear()}-${pad(smallDate.getMonth() + 1)}-${pad(smallDate.getDate())} ${pad(smallDate.getHours())}:${pad(smallDate.getMinutes())}:${pad(smallDate.getSeconds())}`;
  expect(
    serializeZmApiRsql(condition("created_at", "ge", smallTs), {
      fieldTypes: { created_at: "datetime" },
    }),
  ).toBe(`created_at=ge="${expectedSmall}"`);
});

test("serializeZmApiRsql handles null, empty string, unset and in/notIn restrictions", () => {
  expect(serializeZmApiRsql(condition("name", "eq", null))).toBe("name==null");
  expect(serializeZmApiRsql(condition("name", "ne", null))).toBe("name!=null");
  expect(serializeZmApiRsql(condition("name", "eq", ""))).toBe('name==""');
  expect(serializeZmApiRsql(condition("name", "isNull", undefined))).toBe(
    "name==null",
  );
  expect(serializeZmApiRsql(condition("name", "isNotNull", ""))).toBe(
    "name!=null",
  );
  expect(serializeZmApiRsql(condition("name", "eq", undefined))).toBe("");
  expect(serializeZmApiRsql(condition("tag", "in", []))).toBe("");
  expect(serializeZmApiRsql(condition("tag", "in", [null]))).toBe("tag==null");
  expect(serializeZmApiRsql(condition("tag", "in", [null, "a"]))).toBe(
    '(tag=in=("a"),tag==null)',
  );
  expect(serializeZmApiRsql(condition("tag", "notIn", [null, "a"]))).toBe(
    '(tag=out=("a");tag!=null)',
  );
  expect(
    serializeZmApiRsql(
      group("and", [
        condition("tag", "in", []),
        condition("tag", "notIn", []),
        condition("tag", "between", [null, ""]),
      ]),
    ),
  ).toBe("");
  expect(serializeZmApiRsql(condition("tag", "in", [undefined]))).toBe("");
  expect(serializeZmApiRsql(condition("tag", "in", [undefined, "a"]))).toBe(
    'tag=in=("a")',
  );
  expect(serializeZmApiRsql(condition("tag", "notIn", [undefined]))).toBe("");
  expect(serializeZmApiRsql(condition("tag", "in", [null, undefined]))).toBe(
    "tag==null",
  );
  expect(() =>
    serializeZmApiRsql(condition("name", "in", ["a,b", true])),
  ).toThrow(/RAC-QUERY-VALUE/);
  expect(
    serializeZmApiRsql(condition("name", "in", ["a,b", true]), {
      fieldTypes: { name: "string" },
    }),
  ).toBe('name=in=("a,b","true")');
  expect(() =>
    serializeZmApiRsql(
      condition("birthday", "in", ["2026-01-01", "2026-01-02"]),
      { fieldTypes: { birthday: "date" } },
    ),
  ).toThrow(/RAC-QUERY-VALUE/);
  expect(() =>
    serializeZmApiRsql(condition("birthday", "in", [new Date(2026, 0, 1)])),
  ).toThrow(/RAC-QUERY-VALUE/);
  expect(
    serializeZmApiRsql(condition("birthday", "in", [null]), {
      fieldTypes: { birthday: "date" },
    }),
  ).toBe("birthday==null");
  expect(() =>
    serializeZmApiRsql(condition("tag", "in", "a" as unknown as unknown[])),
  ).toThrow(/RAC-QUERY-VALUE/);
});

test("serializeZmApiRsql rejects Date when fieldType is string/integer/number/boolean", () => {
  const sample = new Date(2026, 0, 2);
  for (const fieldType of ["string", "integer", "number", "boolean"] as const) {
    expect(() =>
      serializeZmApiRsql(condition("val", "eq", sample), {
        fieldTypes: { val: fieldType },
      }),
    ).toThrow(/RAC-QUERY-VALUE/);
  }
  expect(
    serializeZmApiRsql(condition("val", "eq", sample), {
      fieldTypes: { val: "date" },
    }),
  ).toBe('val=="2026-01-02"');
  expect(
    serializeZmApiRsql(condition("val", "eq", new Date(2026, 0, 2, 3, 4, 5)), {
      fieldTypes: { val: "datetime" },
    }),
  ).toBe('val=="2026-01-02 03:04:05"');
  expect(
    serializeZmApiRsql(condition("val", "eq", new Date(2026, 0, 2, 3, 4, 5))),
  ).toBe('val=="2026-01-02 03:04:05"');
  expect(() =>
    serializeZmApiRsql(condition("val", "eq", new Date(Number.NaN)), {
      fieldTypes: { val: "date" },
    }),
  ).toThrow(/RAC-QUERY-VALUE/);
});

test("serializeZmApiRsql fieldMap/fieldTypes ignore prototype keys and enforce schema", () => {
  const options = {
    fieldMap: { keyword: "user_name", code: "code", ids: "id" },
    fieldTypes: {
      keyword: "string",
      code: "string",
      ids: "integer",
      enabled: "boolean",
      birthday: "date",
    },
    allowedFields: ["user_name", "code", "id", "enabled", "birthday"],
  } as const;
  expect(
    serializeZmApiRsql(condition("toString", "contains", "x"), {
      fieldMap: { keyword: "name" },
      fieldTypes: { keyword: "string" },
    }),
  ).toBe('toString=="%x%"');
  expect(() =>
    serializeZmApiRsql(condition("__proto__", "eq", 1), {
      fieldMap: { keyword: "name" },
      fieldTypes: { keyword: "string" },
    }),
  ).toThrow(/__proto__/);
  expect(() =>
    serializeZmApiRsql(condition("__proto__", "eq", 1), {
      fieldMap: { keyword: "name" },
      fieldTypes: { keyword: "string" },
    }),
  ).not.toThrow(/\[object Object\]/);
  expect(serializeZmApiRsql(condition("keyword", "eq", "00123"), options)).toBe(
    'user_name=="00123"',
  );
  expect(serializeZmApiRsql(condition("code", "in", [123]), options)).toBe(
    'code=in=("123")',
  );
  expect(serializeZmApiRsql(condition("ids", "in", ["1", 2, -3]), options)).toBe(
    'id=in=(1,2,"-3")',
  );
  expect(serializeZmApiRsql(condition("enabled", "ne", "false"), options)).toBe(
    "enabled!=false",
  );
  expect(
    serializeZmApiRsql(condition("birthday", "eq", new Date(2026, 0, 2)), options),
  ).toBe('birthday=="2026-01-02"');
  expect(() => serializeZmApiRsql(condition("secret", "eq", 1), options)).toThrow(
    /RAC-QUERY-FIELD/,
  );
  expect(() =>
    serializeZmApiRsql(condition("code", "contains", "x"), {
      fieldTypes: { code: "integer" },
    }),
  ).toThrow(/RAC-QUERY-VALUE/);
  for (const field of ["a.b", "123abc", "a b", "name;id==1"]) {
    expect(() => serializeZmApiRsql(condition(field, "eq", 1))).toThrow(
      /RAC-QUERY-FIELD/,
    );
  }
  for (const value of [Number.NaN, Infinity, { a: 1 }]) {
    expect(() => serializeZmApiRsql(condition("n", "eq", value))).toThrow(
      /RAC-QUERY-VALUE/,
    );
  }
  expect(serializeZmApiRsql(condition("name", "eq", 'a";b\\c\nd'))).toBe(
    'name=="a\\";b\\\\c\\nd"',
  );
  expect(serializeZmApiRsql(condition("name", "eq", "a\0b"))).toBe(
    'name=="a\\x00b"',
  );
});

test("serializeZmApiRsql validates real calendar dates including leap years for date and datetime", () => {
  // Valid leap-year and boundary calendar dates.
  expect(
    serializeZmApiRsql(condition("day", "eq", "2024-02-29"), {
      fieldTypes: { day: "date" },
    }),
  ).toBe('day=="2024-02-29"');
  expect(
    serializeZmApiRsql(condition("day", "eq", "2000-02-29"), {
      fieldTypes: { day: "date" },
    }),
  ).toBe('day=="2000-02-29"');
  expect(
    serializeZmApiRsql(condition("day", "eq", "2024-02-29T23:59:59Z"), {
      fieldTypes: { day: "date" },
    }),
  ).toBe('day=="2024-02-29"');
  expect(
    serializeZmApiRsql(condition("ts", "ge", "2024-02-29 12:30:00"), {
      fieldTypes: { ts: "datetime" },
    }),
  ).toBe('ts=ge="2024-02-29 12:30:00"');
  expect(
    serializeZmApiRsql(condition("ts", "le", "2000-02-29T08:15:00+08:00"), {
      fieldTypes: { ts: "datetime" },
    }),
  ).toBe('ts=le="2000-02-29T08:15:00+08:00"');

  // Invalid calendar dates (non-leap Feb 29, century non-leap 1900/2100, Apr 31, month 13/00, day 00, bad times).
  const invalidDates = [
    "2026-02-29",
    "1900-02-29",
    "2100-02-29",
    "2026-02-30",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "0000-02-29",
    "2024-02-29T24:00:00",
    "2024-02-29 12:60:00",
    "2024-02-29Tnot-a-time",
    "not-a-date",
  ];
  for (const bad of invalidDates) {
    expect(() =>
      serializeZmApiRsql(condition("day", "eq", bad), {
        fieldTypes: { day: "date" },
      }),
    ).toThrow(/RAC-QUERY-VALUE/);
    expect(() =>
      serializeZmApiRsql(condition("ts", "eq", bad), {
        fieldTypes: { ts: "datetime" },
      }),
    ).toThrow(/RAC-QUERY-VALUE/);
  }
});

test("isQueryNode keeps legacy non-scalar values on isNull/isNotNull", () => {
  expect(isQueryNode(condition("deleted_at", "isNull", {}))).toBe(true);
  expect(isQueryNode(condition("deleted_at", "isNotNull", { legacy: 1 }))).toBe(
    true,
  );
  expect(isQueryNode(condition("name", "eq", {}))).toBe(false);
});
