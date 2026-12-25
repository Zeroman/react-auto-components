import { RacError, valueKind } from "../core/errors";
import type { DataSourceCapabilities } from "../core/capabilities";
import { emptyQuery, type QueryNode } from "../core/query";
import type { DataSource, TableQuery } from "../components/AutoTable/types";
import {
  buildRequestUrl,
  createHttpDataSource,
  parseMappedResponse,
  resolveFieldName,
  withDefaultHeader,
  type HttpDataSourceOptions,
  type ResponseMappingOptions,
} from "./http";

export interface JsonDataSourceOptions<T extends object = Record<string, unknown>> {
  /** Target endpoint URL, e.g. `"/api/orders/search"`. */
  url: string;
  /** HTTP method. Default `"POST"`. */
  method?: "POST" | "PUT" | "PATCH";
  /**
   * Transform the mapped `TableQuery` into the JSON body.
   * Defaults to sending `{ ...body, pageIndex, pageSize, sort, filter }` (full `QueryNode` tree).
   */
  buildBody?: (query: TableQuery) => unknown;
  /** Pagination base applied to `pageIndex` in the default body (`0` or `1`). Default `0`. */
  pageBase?: 0 | 1;
  /** Maps frontend query/sort field names to server field names before sending the body. */
  fieldMap?: Readonly<Record<string, string>>;
  /** Allowed server field names (after `fieldMap`) for filters and sorts. */
  allowedFields?: readonly string[];
  /** Extra static fields merged before query fields in the default JSON body. */
  body?: Readonly<Record<string, unknown>>;
  /** Extra static query parameters appended to the URL. */
  params?: Readonly<Record<string, string | number | boolean>>;
  /** Static headers or per-request header factory. Sets `Content-Type: application/json` unless overridden. */
  headers?: HttpDataSourceOptions<T>["headers"];
  /** Optional base `AbortSignal` combined with the table's request signal. */
  signal?: AbortSignal;
  /** Custom fetch implementation (defaults to `globalThis.fetch`). */
  fetch?: typeof globalThis.fetch;
  /** JSON response path mapping and row mapper. */
  response?: ResponseMappingOptions<T>;
  /** Custom error parser for non-2xx responses (defaults to `parseApiProblem`). */
  parseError?: HttpDataSourceOptions<T>["parseError"];
  /** Optional query capability metadata used by `AutoTable` to adapt filter and sort UIs. */
  capabilities?: DataSourceCapabilities;
}

function invalidJsonValue(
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
    "createJsonDataSource",
    "RAC-QUERY-VALUE",
    `field "${field}" value (${kind}) cannot be serialized as ${expected}.`,
    "Pass null, string, boolean, finite number, or valid Date values (and valid [from, to] bounds for between).",
  );
}

function normalizeJsonScalar(field: string, value: unknown): unknown {
  if (value === null) return null;
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value))
      throw invalidJsonValue(field, value, "finite number");
    return value;
  }
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime()))
      throw invalidJsonValue(field, value, "valid Date");
    return new Date(value.getTime());
  }
  throw invalidJsonValue(
    field,
    value,
    "null, string, boolean, finite number, or valid Date",
  );
}

function normalizeQueryNode(
  node: QueryNode,
  options: JsonDataSourceOptions<any>,
): QueryNode | null {
  if (node.kind === "group") {
    const children = node.children
      .map((child) => normalizeQueryNode(child, options))
      .filter((child): child is QueryNode => child !== null);
    return {
      kind: "group",
      operator: node.operator,
      children,
    };
  }
  const field = resolveFieldName("createJsonDataSource", node.field, {
    fieldMap: options.fieldMap,
    allowedFields: options.allowedFields,
    role: "filter field",
  });
  const base = {
    kind: "condition" as const,
    field,
    operator: node.operator,
    ...(node.ignoreCase !== undefined ? { ignoreCase: node.ignoreCase } : {}),
  };

  if (node.operator === "isNull" || node.operator === "isNotNull") {
    return { ...base, value: null };
  }

  if (node.operator === "in" || node.operator === "notIn") {
    if (!Array.isArray(node.value))
      throw invalidJsonValue(field, node.value, "array");
    const items: unknown[] = [];
    // Index loop also skips sparse-array holes so JSON.stringify never turns
    // undefined entries into null, while explicit null items are preserved.
    for (let i = 0; i < node.value.length; i++) {
      const item = node.value[i];
      if (item === undefined) continue;
      items.push(normalizeJsonScalar(field, item));
    }
    return { ...base, value: items };
  }

  if (node.operator === "between") {
    if (!Array.isArray(node.value) || node.value.length !== 2) {
      throw new RacError(
        "createJsonDataSource",
        "RAC-QUERY-BETWEEN",
        `field "${node.field}" has match="between" with ${valueKind(node.value)}; a between condition needs a two-item [from, to] array.`,
        "Store [from, to] (either side may be null for an open range) on this field, or clear the value so the condition is omitted from the query.",
      );
    }
    const normalizeBound = (bound: unknown) =>
      bound === undefined || bound === null || bound === ""
        ? null
        : normalizeJsonScalar(field, bound);
    const from = normalizeBound(node.value[0]);
    const to = normalizeBound(node.value[1]);
    if (from === null && to === null) return null;
    return { ...base, value: [from, to] };
  }

  if (node.value === undefined) return null;
  return { ...base, value: normalizeJsonScalar(field, node.value) };
}

/**
 * Build a JSON POST `AutoTable` `dataSource` on top of `createHttpDataSource`.
 * Sends the complete `{ pageIndex, pageSize, sort, filter }` query AST (including
 * nested AND/OR groups and all operators) without flattening or relaxing conditions.
 */
export function createJsonDataSource<T extends object = Record<string, unknown>>(
  options: JsonDataSourceOptions<T>,
): DataSource<T> {
  return createHttpDataSource<T>({
    fetch: options.fetch,
    headers: withDefaultHeader(
      options.headers,
      "Content-Type",
      "application/json",
    ),
    signal: options.signal,
    parseError: options.parseError,
    capabilities: options.capabilities,
    buildRequest: (query) => {
      const sort = query.sort.map((item) => ({
        ...item,
        id: resolveFieldName("createJsonDataSource", item.id, {
          fieldMap: options.fieldMap,
          allowedFields: options.allowedFields,
          role: "sort field",
        }),
      }));
      const filter = normalizeQueryNode(query.filter, options) ?? emptyQuery;
      const mappedQuery: TableQuery = {
        pageIndex: Math.max(0, query.pageIndex) + (options.pageBase ?? 0),
        pageSize: query.pageSize,
        sort,
        filter,
      };
      const payload = options.buildBody
        ? options.buildBody(mappedQuery)
        : {
            ...options.body,
            ...mappedQuery,
          };
      return {
        url: buildRequestUrl(options.url, options.params),
        method: options.method ?? "POST",
        body: JSON.stringify(payload),
      };
    },
    parseResponse: (response, context) =>
      parseMappedResponse<T>(
        response,
        context.request.url,
        "createJsonDataSource",
        options.response,
      ),
  });
}
