import { queryPreflight } from "../internal/queryPreflight";
import { RacError, valueKind } from "../core/errors";
import type { DataSourceCapabilities } from "../core/capabilities";
import type { QueryNode } from "../core/query";
import type { MatchOperator } from "../core/types";
import type { DataSource, TableQuery, TableSort } from "../components/AutoTable/types";
import {
  buildRequestUrl,
  createHttpDataSource,
  parseMappedResponse,
  resolveFieldName,
  type HttpDataSourceOptions,
  type ResponseMappingOptions,
} from "./http";

const restFieldPattern = /^[^\s\u0000-\u001f\u007f]+$/;
const canonicalOperators: readonly MatchOperator[] = [
  "eq",
  "ne",
  "gt",
  "ge",
  "lt",
  "le",
  "contains",
  "in",
  "notIn",
  "between",
  "isNull",
  "isNotNull",
];

export interface RestPaginationOptions {
  /** Query parameter name for the page number. Default `"page"`. */
  pageParam?: string;
  /** Query parameter name for the page size. Default `"pageSize"`. */
  pageSizeParam?: string;
  /** Page number base sent on the wire: `0` (zero-based) or `1` (one-based). Default `1`. */
  base?: 0 | 1;
}

export interface RestSortOptions {
  /** Query parameter name for sort specification. Default `"sort"`. */
  param?: string;
  /**
   * Sort wire format:
   * - `"colon"` (default): `sort=name:asc,age:desc`
   * - `"space"`: `sort=name asc,age desc`
   * - `"prefix"`: `sort=name,-age`
   * - `"repeat"`: `sort=name:asc&sort=age:desc`
   * - `"pair"`: `sort=name&order=asc` (single sort field only)
   */
  format?: "colon" | "space" | "prefix" | "repeat" | "pair";
  /** Separator between multiple sort items for `"colon"`, `"space"`, and `"prefix"`. Default `","`. */
  separator?: string;
  /** Direction parameter name when `format` is `"pair"`. Default `"order"`. */
  orderParam?: string;
  /** Ascending direction token. Default `"asc"`. */
  asc?: string;
  /** Descending direction token. Default `"desc"`. */
  desc?: string;
  /**
   * Custom sort serializer. Return a string (set on `param`), `[key, value]` entries,
   * or `undefined`/`""` to omit sort parameters.
   */
  serialize?: (
    sort: readonly TableSort[],
    mapField: (field: string) => string,
  ) => string | undefined | readonly (readonly [string, string])[];
}

export type RestFilterParamValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly (string | number | boolean)[];

export interface RestFilterOptions {
  /**
   * Optional query parameter suffixes keyed by operator (e.g. `{ contains: "_like", ge: "_gte", le: "_lte" }`).
   * Unconfigured operators other than `eq` throw `RAC-QUERY-UNSUPPORTED` instead of silently relaxing.
   */
  operatorSuffix?: Partial<Record<MatchOperator, string>>;
  /**
   * How `in` / `notIn` arrays are encoded:
   * - `"reject"` (default): throw `RAC-QUERY-UNSUPPORTED`
   * - `"csv"`: `field=a,b` (rejects items containing `,`)
   * - `"repeat"`: `field=a&field=b`
   */
  arrayFormat?: "reject" | "csv" | "repeat";
  /**
   * Custom filter serializer for REST dialects not covered by flat query params.
   * Return a record or `[key, value]` entry list (empty/undefined values omitted).
   */
  serialize?: (
    filter: QueryNode,
    context: { mapField: (field: string) => string },
  ) =>
    | Readonly<Record<string, RestFilterParamValue>>
    | readonly (readonly [string, string])[]
    | undefined;
}

export interface RestDataSourceOptions<T extends object = Record<string, unknown>> {
  /** GET endpoint URL, e.g. `"/api/users"`. */
  url: string;
  /** Pagination parameter names and base (`0` or `1`). Set `false` to omit pagination params. */
  pagination?: RestPaginationOptions | false;
  /** Sort parameter format and names. Set `false` to disallow sorting (`RAC-QUERY-UNSUPPORTED` if non-empty). */
  sort?: RestSortOptions | false;
  /** Maps frontend query/sort field names to server parameter/field names. */
  fieldMap?: Readonly<Record<string, string>>;
  /** Allowed server field names (after `fieldMap`) for filters and sorts. */
  allowedFields?: readonly string[];
  /** Filter serialization rules. Defaults to strict flat GET `field=value` equality params. */
  filter?: RestFilterOptions;
  /** Extra static query parameters merged before pagination/sort params. */
  params?: Readonly<Record<string, string | number | boolean>>;
  /** Static headers or per-request header factory. */
  headers?: HttpDataSourceOptions<T>["headers"];
  /** Optional base `AbortSignal` combined with the table's request signal. */
  signal?: AbortSignal;
  /** Custom fetch implementation (defaults to `globalThis.fetch`). */
  fetch?: typeof globalThis.fetch;
  /** JSON response path mapping and row mapper. */
  response?: ResponseMappingOptions<T>;
  /** Custom error parser for non-2xx responses (defaults to `parseApiProblem`). */
  parseError?: HttpDataSourceOptions<T>["parseError"];
  /** Optional capability overrides merged on top of the capabilities derived from REST options. */
  capabilities?: DataSourceCapabilities;
}

function unsupported(problem: string, fix: string): RacError {
  return new RacError("createRestDataSource", "RAC-QUERY-UNSUPPORTED", problem, fix);
}

function validateBuiltInParams(options: RestDataSourceOptions<any>): void {
  const active: Array<[role: string, name: string]> = [];
  if (options.pagination !== false) {
    active.push([
      "pagination.pageParam",
      options.pagination?.pageParam ?? "page",
    ]);
    active.push([
      "pagination.pageSizeParam",
      options.pagination?.pageSizeParam ?? "pageSize",
    ]);
  }
  if (options.sort !== false) {
    const cfg = options.sort ?? {};
    active.push(["sort.param", cfg.param ?? "sort"]);
    if ((cfg.format ?? "colon") === "pair") {
      active.push(["sort.orderParam", cfg.orderParam ?? "order"]);
    }
  }
  const seen = new Map<string, string>();
  for (const [role, name] of active) {
    if (typeof name !== "string" || !name || !restFieldPattern.test(name)) {
      throw new RacError(
        "createRestDataSource",
        "RAC-QUERY-FIELD",
        `built-in parameter ${role} ("${String(name)}") must be a non-empty parameter name without whitespace or control characters.`,
        "Configure a valid non-empty query parameter name for pagination and sort options.",
      );
    }
    const existing = seen.get(name);
    if (existing) {
      throw unsupported(
        `built-in parameter "${name}" is configured for both ${existing} and ${role}, which would silently overwrite one of them.`,
        "Give each active pagination and sort parameter (pageParam, pageSizeParam, sort.param, sort.orderParam) a distinct name.",
      );
    }
    seen.set(name, role);
  }
}

function deriveRestCapabilities(
  options: RestDataSourceOptions<any>,
): DataSourceCapabilities {
  const sort: DataSourceCapabilities["sort"] =
    options.sort === false
      ? "none"
      : options.sort?.format === "pair" && !options.sort.serialize
        ? "single"
        : "multi";

  if (options.filter?.serialize) {
    return {
      sort,
      ...options.capabilities,
    };
  }

  const suffixes = options.filter?.operatorSuffix ?? {};
  const hasSuffix = (op: MatchOperator) =>
    Object.hasOwn(suffixes, op) && Boolean(suffixes[op]);
  const arrayFormat = options.filter?.arrayFormat ?? "reject";
  const operators = canonicalOperators.filter((op) => {
    if (op === "eq") return true;
    if (op === "in") return arrayFormat !== "reject";
    if (op === "notIn") return arrayFormat !== "reject" && hasSuffix("notIn");
    if (op === "between") return hasSuffix("ge") && hasSuffix("le");
    return hasSuffix(op);
  });

  return {
    operators,
    logicalOperators: ["and"],
    sort,
    ...options.capabilities,
  };
}

function invalidValue(field: string, value: unknown, expected: string): RacError {
  const kind =
    typeof value === "number" && !Number.isFinite(value)
      ? "non-finite number"
      : value instanceof Date && !Number.isFinite(value.getTime())
        ? "invalid Date"
        : valueKind(value);
  return new RacError(
    "createRestDataSource",
    "RAC-QUERY-VALUE",
    `field "${field}" value (${kind}) cannot be serialized as ${expected}.`,
    "Pass a finite string, number, boolean, or valid Date (and avoid commas in csv in/notIn values).",
  );
}

function serializeScalar(field: string, value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "boolean") return String(value);
  if (typeof value === "number") {
    if (!Number.isFinite(value))
      throw invalidValue(field, value, "finite number");
    return String(value);
  }
  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime()))
      throw invalidValue(field, value, "valid Date");
    return value.toISOString();
  }
  throw invalidValue(field, value, "string, number, boolean, or valid Date");
}

function isEmptyRestNode(node: QueryNode): boolean {
  if (node.kind === "group") {
    // An empty OR group evaluates to false (matches zero rows) and must never
    // be silently omitted; only empty AND groups are safe no-ops.
    if (node.operator === "or") return false;
    return node.children.every(isEmptyRestNode);
  }
  if (node.operator === "isNull" || node.operator === "isNotNull") return false;
  if (node.operator === "between") {
    return (
      Array.isArray(node.value) &&
      node.value.length === 2 &&
      node.value.every((v) => v == null || v === "")
    );
  }
  return node.value === undefined;
}

function mapRestField(
  field: string,
  options: RestDataSourceOptions<any>,
  role: string,
): string {
  const mapped =
    options.fieldMap && Object.hasOwn(options.fieldMap, field)
      ? options.fieldMap[field]
      : field;
  return resolveFieldName("createRestDataSource", field, {
    fieldMap: options.fieldMap,
    allowedFields: options.allowedFields,
    pattern: restFieldPattern,
    patternError: `${role} "${String(mapped)}" contains whitespace or control characters.`,
    patternFix:
      "Map the field with fieldMap to a valid query parameter name without whitespace or control characters.",
    role,
  });
}

function applySortParams(
  params: URLSearchParams,
  sort: readonly TableSort[],
  options: RestDataSourceOptions<any>,
  reservedKeys: Set<string>,
): void {
  if (options.sort === false) {
    if (sort.length > 0) {
      throw unsupported(
        "sorting is disabled (sort: false) but the query contains sort fields.",
        "Remove sorting from the query, configure sort options, or use createJsonDataSource.",
      );
    }
    return;
  }
  const cfg = options.sort ?? {};
  const paramName = cfg.param ?? "sort";
  const format = cfg.format ?? "colon";
  const orderParam = cfg.orderParam ?? "order";
  const asc = cfg.asc ?? "asc";
  const desc = cfg.desc ?? "desc";
  const separator = cfg.separator ?? ",";

  reservedKeys.add(paramName);
  if (format === "pair") reservedKeys.add(orderParam);

  // Clear stale sort parameters from the base URL or static `params`.
  params.delete(paramName);
  if (format === "pair") params.delete(orderParam);

  if (sort.length === 0) return;

  const mapField = (field: string) => mapRestField(field, options, "sort field");
  if (cfg.serialize) {
    const paginationKeys = new Set<string>();
    if (options.pagination !== false) {
      paginationKeys.add(options.pagination?.pageParam ?? "page");
      paginationKeys.add(options.pagination?.pageSizeParam ?? "pageSize");
    }
    const serialized = cfg.serialize(sort, mapField);
    if (!serialized) return;
    if (typeof serialized === "string") {
      params.set(paramName, serialized);
      return;
    }
    for (const [key, value] of serialized) {
      if (paginationKeys.has(key)) {
        throw unsupported(
          `sort parameter "${key}" collides with a reserved pagination parameter.`,
          "Change pagination parameter names or return non-colliding parameter names from sort.serialize.",
        );
      }
      reservedKeys.add(key);
      params.append(key, value);
    }
    return;
  }

  if (format === "pair") {
    if (sort.length > 1) {
      throw unsupported(
        `sort format "pair" (${paramName}/${orderParam}) cannot represent ${sort.length} sort fields.`,
        'Use a multi-sort format ("colon", "space", "prefix", or "repeat"), provide sort.serialize, or use createJsonDataSource.',
      );
    }
    const item = sort[0];
    params.set(paramName, mapField(item.id));
    params.set(orderParam, item.desc ? desc : asc);
    return;
  }

  const formatted = sort.map((item) => {
    const field = mapField(item.id);
    const dir = item.desc ? desc : asc;
    if (format === "space") return `${field} ${dir}`;
    if (format === "prefix") return item.desc ? `-${field}` : field;
    return `${field}:${dir}`;
  });

  if (format === "repeat") {
    for (const entry of formatted) params.append(paramName, entry);
    return;
  }
  params.set(paramName, formatted.join(separator));
}

function appendUniqueParam(
  params: URLSearchParams,
  key: string,
  values: readonly string[],
  usedKeys: Set<string>,
  staticKeys: Set<string>,
  reservedKeys: Set<string>,
): void {
  if (reservedKeys.has(key)) {
    throw unsupported(
      `filter parameter "${key}" collides with a reserved pagination or sort parameter.`,
      "Rename the field with fieldMap, change pagination/sort parameter names, or use createJsonDataSource.",
    );
  }
  if (staticKeys.has(key)) {
    throw unsupported(
      `filter parameter "${key}" collides with an existing URL or static query parameter.`,
      "Rename the filter parameter with fieldMap, remove the conflicting static parameter, or use createJsonDataSource.",
    );
  }
  if (usedKeys.has(key)) {
    throw unsupported(
      `filter parameter "${key}" is specified more than once and cannot be represented unambiguously as flat GET parameters.`,
      "Merge duplicate conditions on the same field, map distinct parameters with filter.operatorSuffix/fieldMap, provide filter.serialize, or use createJsonDataSource.",
    );
  }
  usedKeys.add(key);
  for (const value of values) params.append(key, value);
}

function applyFlatFilter(
  params: URLSearchParams,
  filter: QueryNode,
  options: RestDataSourceOptions<any>,
  staticKeys: Set<string>,
  reservedKeys: Set<string>,
): void {
  const filterCfg = options.filter ?? {};
  const suffixes = filterCfg.operatorSuffix ?? {};
  const arrayFormat = filterCfg.arrayFormat ?? "reject";
  const usedKeys = new Set<string>();

  const emitArray = (field: string, key: string, raw: unknown, op: "in" | "notIn") => {
    if (!Array.isArray(raw)) throw invalidValue(field, raw, "array");
    if (raw.length === 0) {
      throw unsupported(
        `empty "${op}" list on field "${field}" cannot be represented safely as flat GET parameters (omitting it would match all rows).`,
        "Remove the empty condition (compactQuery) before calling the source, or use createJsonDataSource.",
      );
    }
    const items: string[] = [];
    for (const item of raw) {
      if (item === undefined) continue;
      if (item === null) {
        throw unsupported(
          `null inside "${op}" on field "${field}" cannot be represented safely as flat GET parameters.`,
          "Use filter.serialize for a custom null encoding or switch to createJsonDataSource.",
        );
      }
      const serialized = serializeScalar(field, item);
      if (arrayFormat === "csv" && serialized.includes(",")) {
        throw invalidValue(
          field,
          item,
          'csv array item without "," characters',
        );
      }
      items.push(serialized);
    }
    if (items.length === 0) {
      throw unsupported(
        `"${op}" list on field "${field}" contains only undefined items and cannot be represented safely as flat GET parameters.`,
        "Remove the empty condition before calling the source, or use createJsonDataSource.",
      );
    }
    appendUniqueParam(
      params,
      key,
      arrayFormat === "csv" ? [items.join(",")] : items,
      usedKeys,
      staticKeys,
      reservedKeys,
    );
  };

  const visit = (node: QueryNode): void => {
    if (node.kind === "group") {
      if (node.operator === "or") {
        if (node.children.length === 0) {
          throw unsupported(
            'empty "or" group matches no rows and cannot be represented safely as flat REST GET query parameters.',
            "Remove the empty OR group, use an empty AND group to match all rows, provide filter.serialize, or use createJsonDataSource.",
          );
        }
        const active = node.children.filter((child) => !isEmptyRestNode(child));
        if (active.length === 0) {
          throw unsupported(
            'logical "or" group has no active conditions and cannot be represented safely as flat REST GET query parameters.',
            "Remove the empty OR group, provide filter.serialize, or use createJsonDataSource.",
          );
        }
        if (active.length > 1 || active.length !== node.children.length) {
          throw unsupported(
            'logical "or" group with multiple conditions cannot be represented as flat REST GET query parameters.',
            "Use createJsonDataSource (POST query tree), provide filter.serialize, or simplify the query to AND conditions.",
          );
        }
        visit(active[0]);
        return;
      }
      const active = node.children.filter((child) => !isEmptyRestNode(child));
      if (active.length === 0) return;
      for (const child of active) visit(child);
      return;
    }

    const field = mapRestField(node.field, options, "filter field");
    if (node.ignoreCase === true) {
      throw unsupported(
        `ignoreCase on field "${field}" cannot be represented as flat REST GET query parameters.`,
        "Remove ignoreCase, provide filter.serialize matching your backend dialect, or use createJsonDataSource.",
      );
    }
    const suffix = Object.hasOwn(suffixes, node.operator)
      ? suffixes[node.operator]
      : undefined;

    if (node.operator === "eq") {
      if (node.value === undefined) return;
      if (node.value === null) {
        throw unsupported(
          `null equality on field "${field}" cannot be distinguished from the string "null" in flat GET query parameters.`,
          "Use filter.serialize for a custom null encoding or switch to createJsonDataSource.",
        );
      }
      const key = `${field}${suffix ?? ""}`;
      appendUniqueParam(
        params,
        key,
        [serializeScalar(field, node.value)],
        usedKeys,
        staticKeys,
        reservedKeys,
      );
      return;
    }

    if (node.operator === "in") {
      if (arrayFormat === "reject") {
        throw unsupported(
          `operator "in" on field "${field}" is disabled in default strict REST mode.`,
          'Set filter.arrayFormat to "csv" or "repeat", provide filter.serialize, or use createJsonDataSource.',
        );
      }
      emitArray(field, `${field}${suffix ?? ""}`, node.value, "in");
      return;
    }

    if (node.operator === "notIn") {
      if (!suffix || arrayFormat === "reject") {
        throw unsupported(
          `operator "notIn" on field "${field}" cannot be represented in default flat REST mode.`,
          'Configure both filter.operatorSuffix.notIn and filter.arrayFormat ("csv" or "repeat"), provide filter.serialize, or use createJsonDataSource.',
        );
      }
      emitArray(field, `${field}${suffix}`, node.value, "notIn");
      return;
    }

    if (node.operator === "between") {
      if (!Array.isArray(node.value) || node.value.length !== 2) {
        throw new RacError(
          "createRestDataSource",
          "RAC-QUERY-BETWEEN",
          `field "${node.field}" has match="between" with ${valueKind(node.value)}; a between condition needs a two-item [from, to] array.`,
          "Store [from, to] (either side may be null for an open range) on this field, or clear the value so the condition is omitted from the query.",
        );
      }
      const from =
        node.value[0] == null || node.value[0] === "" ? null : node.value[0];
      const to =
        node.value[1] == null || node.value[1] === "" ? null : node.value[1];
      if (from == null && to == null) return;
      const geSuffix = Object.hasOwn(suffixes, "ge") ? suffixes.ge : undefined;
      const leSuffix = Object.hasOwn(suffixes, "le") ? suffixes.le : undefined;
      if (!geSuffix || !leSuffix) {
        throw unsupported(
          `operator "between" on field "${field}" requires both ge and le parameter suffixes in flat REST mode.`,
          'Configure filter.operatorSuffix: { ge: "_gte", le: "_lte" }, provide filter.serialize, or use createJsonDataSource.',
        );
      }
      if (from != null) {
        appendUniqueParam(
          params,
          `${field}${geSuffix}`,
          [serializeScalar(field, from)],
          usedKeys,
          staticKeys,
          reservedKeys,
        );
      }
      if (to != null) {
        appendUniqueParam(
          params,
          `${field}${leSuffix}`,
          [serializeScalar(field, to)],
          usedKeys,
          staticKeys,
          reservedKeys,
        );
      }
      return;
    }

    if (node.operator === "isNull" || node.operator === "isNotNull") {
      if (!suffix) {
        throw unsupported(
          `operator "${node.operator}" on field "${field}" cannot be represented in default flat REST mode.`,
          `Configure filter.operatorSuffix.${node.operator}, provide filter.serialize, or use createJsonDataSource.`,
        );
      }
      appendUniqueParam(
        params,
        `${field}${suffix}`,
        ["true"],
        usedKeys,
        staticKeys,
        reservedKeys,
      );
      return;
    }

    // ne / gt / ge / lt / le / contains
    if (!suffix) {
      throw unsupported(
        `operator "${node.operator}" on field "${field}" cannot be represented in default flat REST mode.`,
        `Configure filter.operatorSuffix.${node.operator}, provide filter.serialize, or use createJsonDataSource.`,
      );
    }
    if (node.value === undefined) return;
    if (node.value === null) {
      throw unsupported(
        `null value for operator "${node.operator}" on field "${field}" cannot be represented safely as flat GET parameters.`,
        "Use filter.serialize for a custom null encoding or switch to createJsonDataSource.",
      );
    }
    if (
      node.operator !== "contains" &&
      node.operator !== "ne" &&
      node.value === ""
    ) {
      throw invalidValue(field, node.value, `non-empty ${node.operator} bound`);
    }
    appendUniqueParam(
      params,
      `${field}${suffix}`,
      [serializeScalar(field, node.value)],
      usedKeys,
      staticKeys,
      reservedKeys,
    );
  };

  visit(filter);
}

export type RestDataSource<T extends object> = DataSource<T> & {
  /** Check request serialization without calling fetch or header factories. */
  explain(query: TableQuery):
    | { supported: true }
    | { supported: false; error: RacError };
};

/**
 * Build a GET REST `AutoTable` `dataSource` on top of `createHttpDataSource`.
 * Supports configurable pagination base (`0` or `1`), parameter/field mapping,
 * sort formatting, response dot-path mapping, and strict `RAC-QUERY-UNSUPPORTED`
 * errors for query constructs flat GET parameters cannot express.
 */
export function createRestDataSource<T extends object = Record<string, unknown>>(
  options: RestDataSourceOptions<T>,
): RestDataSource<T> {
  validateBuiltInParams(options);
  const buildRequest = (query: TableQuery) => {
    const requestUrl = buildRequestUrl(options.url, options.params, (params) => {
      const reservedKeys = new Set<string>();
      const pagination = options.pagination;
      if (pagination !== false) {
        const pageParam = pagination?.pageParam ?? "page";
        const pageSizeParam = pagination?.pageSizeParam ?? "pageSize";
        const base = pagination?.base ?? 1;
        reservedKeys.add(pageParam);
        reservedKeys.add(pageSizeParam);
        params.set(pageParam, String(Math.max(0, query.pageIndex) + base));
        params.set(pageSizeParam, String(query.pageSize));
      }

      applySortParams(params, query.sort, options, reservedKeys);

      // Keys coming from base URL or `options.params` (excluding pagination/sort keys)
      // must not be silently overwritten by flat filter parameters.
      const staticKeys = new Set<string>();
      params.forEach((_value, key) => {
        if (!reservedKeys.has(key)) staticKeys.add(key);
      });

      const serializeFilter = options.filter?.serialize;
      if (serializeFilter) {
        const mapField = (field: string) =>
          mapRestField(field, options, "filter field");
        const result = serializeFilter(query.filter, { mapField });
        if (!result) return;
        if (Array.isArray(result)) {
          for (const [key, value] of result) params.append(key, value);
          return;
        }
        for (const [key, value] of Object.entries(result)) {
          if (value == null) continue;
          if (Array.isArray(value)) {
            for (const item of value) params.append(key, String(item));
          } else {
            params.set(key, String(value));
          }
        }
        return;
      }

      applyFlatFilter(params, query.filter, options, staticKeys, reservedKeys);
    });
    return { url: requestUrl, method: "GET" as const };
  };
  const source = createHttpDataSource<T>({
    fetch: options.fetch,
    headers: options.headers,
    signal: options.signal,
    parseError: options.parseError,
    capabilities: deriveRestCapabilities(options),
    buildRequest,
    parseResponse: (response, context) =>
      parseMappedResponse<T>(
        response,
        context.request.url,
        "createRestDataSource",
        options.response,
      ),
  });
  const rest = Object.assign(source, {
    explain(query: TableQuery) {
      try {
        buildRequest(query);
        return { supported: true } as const;
      } catch (error) {
        if (!(error instanceof RacError)) throw error;
        return { supported: false, error } as const;
      }
    },
  });
  if (!options.filter?.serialize && !(options.sort && options.sort.serialize))
    Object.assign(rest, {
      [queryPreflight](query: TableQuery) {
        const plan = rest.explain(query);
        return plan.supported ? undefined : plan.error;
      },
    });
  return rest;
}
