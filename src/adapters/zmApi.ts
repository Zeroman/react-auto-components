import {
  apiProblemMeta,
  parseApiProblem,
  RacError,
  valueKind,
} from "../core/errors";
import type { QueryNode } from "../core/query";
import type { DataSource, TableQuery } from "../components/AutoTable/types";
import {
  buildRequestUrl,
  createHttpDataSource,
  parseMappedResponse,
  resolveFieldName,
  type HttpDataSourceOptions,
} from "./http";

/** Server column types supported by `serializeZmApiRsql` value formatting. */
export type ZmApiRsqlFieldType =
  | "string"
  | "integer"
  | "number"
  | "boolean"
  | "date"
  | "datetime";

export interface ZmApiRsqlOptions {
  /** Expected server field types, keyed by `QueryNode.field` before `fieldMap`. */
  fieldTypes?: Readonly<Record<string, ZmApiRsqlFieldType>>;
  /** Maps query field names to server column names before serialization. */
  fieldMap?: Readonly<Record<string, string>>;
  /** Allowed server field names (after `fieldMap`). Omit to disable the allowlist check. */
  allowedFields?: readonly string[];
}

export interface ZmApiDataSourceOptions<
  T extends object = Record<string, unknown>,
> {
  /** zm_api page/list endpoint, e.g. `/users/page` (page) or `/users` (list). */
  url: string;
  /**
   * `"page"` sends `page_num`/`page_size`; `"list"` sends `limit` and no `page_num`/`offset`
   * (use with `AutoTable` `pagination={false}` because zm_api list endpoints do not paginate).
   * Default `"page"`.
   */
  mode?: "page" | "list";
  /** Maximum rows for list mode (`limit`). Defaults to `pageSize`. */
  limit?: number;
  /**
   * Maps row/query field names to exact server `snake_case` RSQL/sort column names.
   * Prefer explicit mappings for camelCase keys because zm_api uses different case
   * normalizers for `rsql` (`get_lower_case_name`) and `sort` (`camel_to_underline`).
   */
  fieldMap?: Readonly<Record<string, string>>;
  /** Server value types keyed by the frontend query field name. */
  fieldTypes?: Readonly<Record<string, ZmApiRsqlFieldType>>;
  /** Server column names (after `fieldMap`) allowed in filters and sorts. */
  allowedFields?: readonly string[];
  /** Extra static query parameters merged before the built-in ones. */
  params?: Readonly<Record<string, string | number | boolean>>;
  /** Static headers or per-request header factory. */
  headers?: HttpDataSourceOptions<T>["headers"];
  /** Optional base `AbortSignal` combined with the table's request signal. */
  signal?: AbortSignal;
  /** Custom fetch implementation (defaults to `globalThis.fetch`). */
  fetch?: typeof globalThis.fetch;
  /** Custom error parser for non-2xx responses (defaults to `parseApiProblem`). */
  parseError?: HttpDataSourceOptions<T>["parseError"];
  /** Maps a returned server row (e.g. externalized aliases) to the table row shape. */
  mapRow?: (row: Record<string, unknown>) => T;
}

const rsqlIdentifier = /^[A-Za-z][A-Za-z0-9_]*$/;
const openBound = (v: unknown) => (v == null || v === "" ? null : v);
const decimalText = (v: string) =>
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim());
const pad2 = (n: number) => String(n).padStart(2, "0");

function formatLocalDate(d: Date): string {
  return `${String(d.getFullYear()).padStart(4, "0")}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}
function formatLocalDateTime(d: Date): string {
  return `${formatLocalDate(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function isValidCalendarDate(
  year: number,
  month: number,
  day: number,
): boolean {
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const maxDay =
    month === 2
      ? isLeap
        ? 29
        : 28
      : month === 4 || month === 6 || month === 9 || month === 11
        ? 30
        : 31;
  return day <= maxDay;
}

function isValidTimePart(time: string): boolean {
  const match =
    /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(?:[Zz]|([+-])(\d{2}):?(\d{2}))?$/.exec(
      time,
    );
  if (!match) return false;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  const second = match[3] !== undefined ? Number(match[3]) : 0;
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (match[5] !== undefined) {
    const tzHour = Number(match[6]);
    const tzMinute = Number(match[7]);
    if (tzHour > 23 || tzMinute > 59) return false;
  }
  return true;
}

function parseCalendarDateString(
  raw: string,
): { datePart: string; trimmed: string } | null {
  const trimmed = raw.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](.+))?$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!isValidCalendarDate(year, month, day)) return null;
  if (match[4] !== undefined && !isValidTimePart(match[4])) return null;
  return { datePart: `${match[1]}-${match[2]}-${match[3]}`, trimmed };
}

function isSupportedDateInstance(d: Date): boolean {
  if (!Number.isFinite(d.getTime())) return false;
  const year = d.getFullYear();
  return year >= 1 && year <= 9999;
}

const quoteString = (v: string) =>
  `"${v
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t")
    .replace(/\0/g, "\\x00")}"`;

/** Expand JS scientific-notation numbers (e.g. `1e-7`, `1e+21`) to plain decimals because zm_api's numeric grammar drops exponents. */
function formatPlainDecimal(n: number): string {
  const s = String(n);
  const match = /^(-?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(s);
  if (!match) return s;
  const [, sign, intPart, fracPart = "", expText] = match;
  const exp = Number(expText);
  const digits = intPart + fracPart;
  const point = intPart.length + exp;
  if (point <= 0) return `${sign}0.${"0".repeat(-point)}${digits}`;
  if (point >= digits.length)
    return `${sign}${digits}${"0".repeat(point - digits.length)}`;
  return `${sign}${digits.slice(0, point)}.${digits.slice(point)}`;
}

function invalidValue(
  field: string,
  value: unknown,
  expected: string,
): RacError {
  const kind =
    typeof value === "number" && !Number.isFinite(value)
      ? "non-finite number"
      : value instanceof Date && !Number.isFinite(value.getTime())
        ? "invalid Date"
        : valueKind(value);
  return new RacError(
    "serializeZmApiRsql",
    "RAC-QUERY-VALUE",
    `field "${field}" value (${kind}) cannot be serialized as ${expected}.`,
    "Pass a finite value matching the field type. Use isNull or isNotNull for SQL NULL, omit empty selections, and pass valid [from, to] bounds for between.",
  );
}

function formatBooleanLiteral(field: string, v: unknown): string {
  if (typeof v === "boolean") return String(v);
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    if (s === "true" || s === "1") return "true";
    if (s === "false" || s === "0") return "false";
  }
  if (v === 1) return "true";
  if (v === 0) return "false";
  throw invalidValue(field, v, "boolean");
}

function formatNumberLiteral(
  field: string,
  v: unknown,
  kind: "integer" | "number",
): string {
  if (typeof v === "number") {
    if (!Number.isFinite(v) || (kind === "integer" && !Number.isSafeInteger(v)))
      throw invalidValue(field, v, kind);
    const s = kind === "integer" ? String(v) : formatPlainDecimal(v);
    // zm_api's numeric grammar rejects a bare leading minus in scalar comparisons.
    return v < 0 ? quoteString(s) : s;
  }
  if (typeof v === "string" && v.trim() !== "") {
    const raw = v.trim();
    if (kind === "integer" ? !/^[+-]?\d+$/.test(raw) : !decimalText(raw))
      throw invalidValue(field, v, kind);
    if (kind === "integer") {
      const negative = raw.startsWith("-");
      const digits = raw.replace(/^[+-]/, "").replace(/^0+(?=\d)/, "");
      return negative && digits !== "0" ? quoteString(`-${digits}`) : digits;
    }
    const normalized = raw.replace(/^\+/, "");
    return normalized.startsWith("-") ? quoteString(normalized) : normalized;
  }
  throw invalidValue(field, v, kind);
}

function scalarLiteral(
  field: string,
  v: unknown,
  type?: ZmApiRsqlFieldType,
): string {
  if (v == null) throw invalidValue(field, v, type ?? "non-null RSQL value");
  switch (type) {
    case "string":
      if (
        typeof v === "string" ||
        typeof v === "boolean" ||
        (typeof v === "number" && Number.isFinite(v))
      )
        return quoteString(String(v));
      throw invalidValue(field, v, "string");
    case "integer":
      return formatNumberLiteral(field, v, "integer");
    case "number":
      return formatNumberLiteral(field, v, "number");
    case "boolean":
      return formatBooleanLiteral(field, v);
    case "date":
      if (v instanceof Date) {
        if (!isSupportedDateInstance(v))
          throw invalidValue(field, v, "date (YYYY-MM-DD)");
        return quoteString(formatLocalDate(v));
      }
      if (typeof v === "string") {
        const parsed = parseCalendarDateString(v);
        if (parsed) return quoteString(parsed.datePart);
      }
      if (typeof v === "number" && Number.isFinite(v)) {
        const d = new Date(v);
        if (!isSupportedDateInstance(d))
          throw invalidValue(field, v, "date (YYYY-MM-DD)");
        return quoteString(formatLocalDate(d));
      }
      throw invalidValue(field, v, "date (YYYY-MM-DD)");
    case "datetime":
      if (v instanceof Date) {
        if (!isSupportedDateInstance(v))
          throw invalidValue(field, v, "datetime");
        return quoteString(formatLocalDateTime(v));
      }
      if (typeof v === "number" && Number.isFinite(v)) {
        const d = new Date(v);
        if (!isSupportedDateInstance(d))
          throw invalidValue(field, v, "datetime");
        return quoteString(formatLocalDateTime(d));
      }
      if (typeof v === "string") {
        const parsed = parseCalendarDateString(v);
        if (parsed) return quoteString(parsed.trimmed);
      }
      throw invalidValue(field, v, "datetime");
    default:
      break;
  }
  if (v instanceof Date) {
    if (!Number.isFinite(v.getTime()))
      throw invalidValue(field, v, "date");
    return quoteString(formatLocalDateTime(v));
  }
  if (typeof v === "string") return quoteString(v);
  if (typeof v === "boolean") return String(v);
  if (typeof v === "number") {
    if (!Number.isFinite(v)) throw invalidValue(field, v, "finite number");
    const s = formatPlainDecimal(v);
    return v < 0 ? quoteString(s) : s;
  }
  throw invalidValue(field, v, "string, number, or boolean");
}

function mapZmApiField(
  component: string,
  field: string,
  options: {
    fieldMap?: Readonly<Record<string, string>>;
    allowedFields?: readonly string[];
  },
  role: string,
): string {
  const mapped =
    options.fieldMap && Object.hasOwn(options.fieldMap, field)
      ? options.fieldMap[field]
      : field;
  return resolveFieldName(component, field, {
    fieldMap: options.fieldMap,
    allowedFields: options.allowedFields,
    pattern: rsqlIdentifier,
    patternError: `${role} "${String(mapped)}" is not a safe zm_api identifier (expected a leading letter, then letters, digits, or underscores; dots are not supported).`,
    patternFix:
      "Start with an ASCII letter and use only letters, digits, and underscores (no dots). Map the column with fieldMap or remove it before serializing.",
    role,
  });
}

/**
 * Serialize a `QueryNode` using the `zm_api` RSQL dialect.
 * Fuzzy `contains` uses `==` with `%` (LIKE) or `~` (ILIKE) inside quotes.
 * Negative numeric scalars are quoted because bare `-5` fails zm_api's parser.
 * Date/datetime `in`/`notIn` lists with non-null items are rejected only here.
 * Empty `in`/`notIn` arrays serialize to `""` (omitted by enclosing groups).
 */
export function serializeZmApiRsql(
  q: QueryNode,
  options: ZmApiRsqlOptions = {},
): string {
  if (q.kind === "group") {
    const parts = q.children
      .map((child) => serializeZmApiRsql(child, options))
      .filter(Boolean);
    return parts.length > 1
      ? `(${parts.join(q.operator === "and" ? ";" : ",")})`
      : (parts[0] ?? "");
  }
  const target = mapZmApiField("serializeZmApiRsql", q.field, options, "field");
  const fieldType =
    options.fieldTypes && Object.hasOwn(options.fieldTypes, q.field)
      ? options.fieldTypes[q.field]
      : undefined;
  if (q.operator === "isNull") return `${target}==null`;
  if (q.operator === "isNotNull") return `${target}!=null`;

  if (q.operator === "in" || q.operator === "notIn") {
    if (!Array.isArray(q.value)) throw invalidValue(target, q.value, "array");
    if (q.value.length === 0) return "";
    // Only explicit `null` maps to SQL NULL; `undefined` items are omitted.
    const items = q.value.filter((v) => v !== null && v !== undefined);
    const hasNull = q.value.some((v) => v === null);
    if (
      items.length > 0 &&
      (fieldType === "date" ||
        fieldType === "datetime" ||
        (!fieldType && items.some((v) => v instanceof Date)))
    ) {
      throw invalidValue(
        target,
        q.value,
        `non-${fieldType ?? "date"} in/notIn list (zm_api turns date/datetime IN lists into NULL; use range comparisons instead)`,
      );
    }
    const emitted = items.map((v) => scalarLiteral(target, v, fieldType));
    if (
      emitted.length > 1 &&
      emitted.some((s) => s === "true" || s === "false") &&
      emitted.some((s) => s.startsWith('"'))
    ) {
      throw invalidValue(
        target,
        q.value,
        "homogeneous in/notIn list (zm_api cannot parse unquoted booleans mixed with quoted values; pass fieldTypes)",
      );
    }
    const list =
      emitted.length > 0
        ? `${target}=${q.operator === "in" ? "in" : "out"}=(${emitted.join(",")})`
        : "";
    if (q.operator === "in") {
      const nullPart = `${target}==null`;
      return list && hasNull
        ? `(${list},${nullPart})`
        : list || (hasNull ? nullPart : "");
    }
    const notNullPart = `${target}!=null`;
    return list && hasNull
      ? `(${list};${notNullPart})`
      : list || (hasNull ? notNullPart : "");
  }

  if (q.operator === "between") {
    if (!Array.isArray(q.value) || q.value.length !== 2)
      throw new RacError(
        "serializeZmApiRsql",
        "RAC-QUERY-BETWEEN",
        `field "${q.field}" has match="between" with ${valueKind(q.value)}; a between condition needs a two-item [from, to] array.`,
        "Store [from, to] (either side may be null for an open range) on this field, or clear the value so the condition is omitted from the query.",
      );
    const a = openBound(q.value[0]);
    const b = openBound(q.value[1]);
    // A fully open range serializes to nothing.
    if (a == null && b == null) return "";
    if (a == null) return `${target}=le=${scalarLiteral(target, b, fieldType)}`;
    if (b == null) return `${target}=ge=${scalarLiteral(target, a, fieldType)}`;
    return `(${target}=ge=${scalarLiteral(target, a, fieldType)};${target}=le=${scalarLiteral(target, b, fieldType)})`;
  }

  if (q.operator === "contains") {
    if (q.value == null || q.value === "") return "";
    if (fieldType && fieldType !== "string")
      throw invalidValue(
        target,
        q.value,
        "string contains (field type is not string)",
      );
    const text =
      typeof q.value === "string" ||
      typeof q.value === "number" ||
      typeof q.value === "boolean"
        ? String(q.value)
        : (() => {
            throw invalidValue(target, q.value, "string contains");
          })();
    const pattern = q.ignoreCase ? `~${text}~` : `%${text}%`;
    return `${target}==${quoteString(pattern)}`;
  }

  if (q.operator === "eq" || q.operator === "ne") {
    if (q.value === undefined) return "";
    if (q.value === null)
      return `${target}${q.operator === "eq" ? "==" : "!="}null`;
    return `${target}${q.operator === "eq" ? "==" : "!="}${scalarLiteral(target, q.value, fieldType)}`;
  }

  // gt / ge / lt / le: blank comparison drafts are omitted.
  if (q.value == null || q.value === "") return "";
  return `${target}=${q.operator}=${scalarLiteral(target, q.value, fieldType)}`;
}

/**
 * Build an `AutoTable` `dataSource` for zm_api `auto_curd` read endpoints on top of
 * `createHttpDataSource`. Sends GET with `URLSearchParams` (encoded once), clears
 * stale `rsql`/`sort` and unused pagination keys from `url`/`params`, rejects non-2xx
 * responses with `ApiProblemError`, and hints `AutoTable` to restrict date `in`/`notIn`.
 */
export function createZmApiDataSource<
  T extends object = Record<string, unknown>,
>(options: ZmApiDataSourceOptions<T>): DataSource<T> {
  return createHttpDataSource<T>({
    fetch: options.fetch,
    headers: options.headers,
    signal: options.signal,
    parseError: async (response, context) => {
      const error = await (options.parseError ?? parseApiProblem)(
        response,
        context,
      );
      return apiProblemMeta(error).errorCode === "invalid_rsql"
        ? Object.assign(error, { invalidQuery: true })
        : error;
    },
    capabilities: { forbidDateIn: true },
    buildRequest: (query: TableQuery) => {
      const requestUrl = buildRequestUrl(options.url, options.params, (params) => {
        if (options.mode === "list") {
          params.delete("page_num");
          params.delete("page_size");
          params.set("limit", String(options.limit ?? query.pageSize));
        } else {
          params.delete("limit");
          params.set("page_num", String(Math.max(0, query.pageIndex) + 1));
          params.set("page_size", String(query.pageSize));
        }

        const rsql = serializeZmApiRsql(query.filter, {
          fieldMap: options.fieldMap,
          fieldTypes: options.fieldTypes,
          allowedFields: options.allowedFields,
        });
        if (rsql) params.set("rsql", rsql);
        else params.delete("rsql");

        const sort = query.sort
          .map(
            (s) =>
              `${mapZmApiField("createZmApiDataSource", s.id, options, "sort field")} ${s.desc ? "desc" : "asc"}`,
          )
          .join(";");
        if (sort) params.set("sort", sort);
        else params.delete("sort");
      });
      return { url: requestUrl, method: "GET" };
    },
    parseResponse: (response, context) =>
      parseMappedResponse<T>(
        response,
        context.request.url,
        "createZmApiDataSource",
        options.mapRow ? { mapRow: options.mapRow } : undefined,
      ),
  });
}
