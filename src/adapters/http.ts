import { RacError, parseApiProblem } from "../core/errors";
import {
  getDataSourceCapabilities,
  withDataSourceCapabilities,
  type DataSourceCapabilities,
} from "../core/capabilities";
import type { DataSource, TableQuery } from "../components/AutoTable/types";

export interface HttpRequestSpec {
  url: string;
  method?: string;
  headers?: HeadersInit;
  body?: BodyInit | null;
  /** Optional signal combined with the table's request signal and `options.signal`. */
  signal?: AbortSignal;
  /** Extra `RequestInit` fields (`credentials`, `mode`, `cache`, etc.). */
  init?: Omit<RequestInit, "method" | "headers" | "body" | "signal">;
}

export interface HttpResponseContext {
  query: TableQuery;
  request: HttpRequestSpec;
  signal: AbortSignal;
}

export interface ResponseMappingOptions<T extends object> {
  /** Dot-separated path to the rows array in the JSON payload (e.g. `"data.items"`). */
  rowsPath?: string;
  /** Dot-separated path to the total count in the JSON payload (e.g. `"meta.total"`). */
  totalPath?: string;
  /** Maps each returned server row to the table row shape. */
  mapRow?: (row: Record<string, unknown>) => T;
}

export type HttpHeadersOption =
  | HeadersInit
  | ((
      query: TableQuery,
      context: { signal: AbortSignal },
    ) => HeadersInit | Promise<HeadersInit>);

export interface HttpDataSourceOptions<T extends object> {
  /** Build the outgoing HTTP request for a `TableQuery`. */
  buildRequest: (
    query: TableQuery,
    context: { signal: AbortSignal },
  ) => HttpRequestSpec | Promise<HttpRequestSpec>;
  /**
   * Parse a 2xx response into `{ rows, total }`.
   * Defaults to JSON parsing supporting root arrays, `{ rows, total }`, or `{ items, total }`.
   */
  parseResponse?: (
    response: Response,
    context: HttpResponseContext,
  ) => Promise<{ rows: T[]; total: number }> | { rows: T[]; total: number };
  /**
   * Convert a non-2xx response into an Error to throw.
   * Defaults to `parseApiProblem(response)`.
   */
  parseError?: (
    response: Response,
    context: HttpResponseContext,
  ) => Promise<Error> | Error;
  /**
   * Default headers merged before per-request headers (`request.headers` wins).
   * Accepts static `HeadersInit` or a sync/async factory called per request.
   */
  headers?: HttpHeadersOption;
  /** Optional base `AbortSignal` combined with the table's per-request signal. */
  signal?: AbortSignal;
  /** Custom fetch implementation (defaults to `globalThis.fetch`). */
  fetch?: typeof globalThis.fetch;
  /** Maps each returned row before resolving `{ rows, total }`. */
  mapRow?: (row: Record<string, unknown>) => T;
  /** Optional query capability metadata used by `AutoTable` to adapt filter and sort UIs. */
  capabilities?: DataSourceCapabilities;
}

export {
  getDataSourceCapabilities,
  withDataSourceCapabilities,
  type DataSourceCapabilities,
};

const UNSAFE_PATH_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export function combineSignals(signals: readonly (AbortSignal | undefined)[]): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const active = signals.filter(
    (s): s is AbortSignal => s !== undefined,
  );
  const unique = [...new Set(active)];
  if (unique.length === 0) {
    return { signal: new AbortController().signal, cleanup: () => {} };
  }
  if (unique.length === 1) {
    return { signal: unique[0], cleanup: () => {} };
  }
  const aborted = unique.find((s) => s.aborted);
  if (aborted) {
    const controller = new AbortController();
    controller.abort(aborted.reason);
    return { signal: controller.signal, cleanup: () => {} };
  }
  const controller = new AbortController();
  const listeners = unique.map((source) => {
    const onAbort = () => controller.abort(source.reason);
    source.addEventListener("abort", onAbort, { once: true });
    return { source, onAbort };
  });
  return {
    signal: controller.signal,
    cleanup: () => {
      for (const { source, onAbort } of listeners)
        source.removeEventListener("abort", onAbort);
    },
  };
}

export function mergeHeaders(
  ...sources: readonly (HeadersInit | undefined)[]
): Headers {
  const result = new Headers();
  for (const init of sources) {
    if (!init) continue;
    const next = new Headers(init);
    next.forEach((value, key) => {
      result.set(key, value);
    });
  }
  if (!result.has("Accept")) result.set("Accept", "application/json");
  return result;
}

/** Add a header only if the caller's static or dynamic headers did not set it. */
export function withDefaultHeader(
  headers: HttpHeadersOption | undefined,
  name: string,
  value: string,
): HttpHeadersOption {
  const apply = (init?: HeadersInit) => {
    const next = new Headers(init);
    if (!next.has(name)) next.set(name, value);
    return next;
  };
  if (typeof headers === "function") {
    return async (query, context) => apply(await headers(query, context));
  }
  return apply(headers);
}

export interface ParsedUrl {
  basePath: string;
  params: URLSearchParams;
  hash: string;
}

export function parseUrlParts(url: string): ParsedUrl {
  const hashIndex = url.indexOf("#");
  const baseWithQuery = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const hash = hashIndex >= 0 ? url.slice(hashIndex) : "";
  const queryIndex = baseWithQuery.indexOf("?");
  const basePath =
    queryIndex >= 0 ? baseWithQuery.slice(0, queryIndex) : baseWithQuery;
  const existingQuery =
    queryIndex >= 0 ? baseWithQuery.slice(queryIndex + 1) : "";
  return {
    basePath,
    params: new URLSearchParams(existingQuery),
    hash,
  };
}

export function formatUrlParts(parts: ParsedUrl): string {
  const queryString = parts.params.toString();
  return `${parts.basePath}${queryString ? `?${queryString}` : ""}${parts.hash}`;
}

export function buildRequestUrl(
  url: string,
  staticParams?: Readonly<Record<string, string | number | boolean>>,
  apply?: (params: URLSearchParams) => void,
): string {
  const parts = parseUrlParts(url);
  for (const [key, value] of Object.entries(staticParams ?? {}))
    parts.params.set(key, String(value));
  apply?.(parts.params);
  return formatUrlParts(parts);
}

export function resolveFieldName(
  component: string,
  field: string,
  options: {
    fieldMap?: Readonly<Record<string, string>>;
    allowedFields?: readonly string[];
    pattern?: RegExp;
    patternError?: string;
    patternFix?: string;
    role?: string;
  } = {},
): string {
  const role = options.role ?? "field";
  const target =
    options.fieldMap && Object.hasOwn(options.fieldMap, field)
      ? options.fieldMap[field]
      : field;
  if (typeof target !== "string" || !target) {
    throw new RacError(
      component,
      "RAC-QUERY-FIELD",
      `${role} "${String(target)}" must be a non-empty string.`,
      "Provide a non-empty field name or map it with fieldMap.",
    );
  }
  if (options.pattern && !options.pattern.test(target)) {
    throw new RacError(
      component,
      "RAC-QUERY-FIELD",
      options.patternError ?? `${role} "${target}" is not a safe field name.`,
      options.patternFix ??
        "Map the field with fieldMap to a safe server field name or remove the condition.",
    );
  }
  if (options.allowedFields && !options.allowedFields.includes(target)) {
    throw new RacError(
      component,
      "RAC-QUERY-FIELD",
      `${role} "${target}" is not in the allowed fields.`,
      "Only query or sort on fields exposed by the resource. Add the server field name to allowedFields or remove the condition.",
    );
  }
  return target;
}

function readDotPath(
  root: unknown,
  path: string,
  component: string,
  label: string,
): { found: boolean; value: unknown } {
  const segments = path.split(".").filter(Boolean);
  if (segments.length === 0) {
    throw new RacError(
      component,
      "RAC-HTTP-RESPONSE",
      `${label} "${path}" is empty.`,
      `Pass a dot-separated JSON path such as "data.items" or omit ${label}.`,
    );
  }
  let current: unknown = root;
  for (const segment of segments) {
    if (UNSAFE_PATH_KEYS.has(segment)) {
      throw new RacError(
        component,
        "RAC-HTTP-RESPONSE",
        `${label} "${path}" contains unsafe segment "${segment}".`,
        `Use plain data property names in ${label} (not __proto__, constructor, or prototype).`,
      );
    }
    if (
      current === null ||
      typeof current !== "object" ||
      !Object.hasOwn(current, segment)
    ) {
      return { found: false, value: undefined };
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return { found: true, value: current };
}

export async function parseMappedResponse<T extends object>(
  response: Response,
  url: string,
  component: string,
  mapping?: ResponseMappingOptions<T>,
): Promise<{ rows: T[]; total: number }> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch (error) {
    throw new RacError(
      component,
      "RAC-HTTP-RESPONSE",
      `response from "${url}" was not valid JSON (${error instanceof Error ? error.message : String(error)}).`,
      "Return a JSON response or provide a custom parseResponse function.",
    );
  }
  let rawRows: unknown[];
  if (mapping?.rowsPath !== undefined) {
    const resolved = readDotPath(payload, mapping.rowsPath, component, "rowsPath");
    if (!resolved.found || !Array.isArray(resolved.value)) {
      throw new RacError(
        component,
        "RAC-HTTP-RESPONSE",
        `response from "${url}" did not contain an array at rowsPath "${mapping.rowsPath}".`,
        "Match rowsPath to the array field in the response JSON, or provide a custom parseResponse function.",
      );
    }
    rawRows = resolved.value;
  } else {
    const candidate = Array.isArray(payload)
      ? payload
      : payload && typeof payload === "object"
        ? ((payload as Record<string, unknown>).rows ??
          (payload as Record<string, unknown>).items)
        : undefined;
    if (!Array.isArray(candidate)) {
      throw new RacError(
        component,
        "RAC-HTTP-RESPONSE",
        `response from "${url}" did not contain a rows/items array.`,
        "Return an array, { rows, total }, or { items, total }, configure response.rowsPath, or provide a custom parseResponse function.",
      );
    }
    rawRows = candidate;
  }

  let total: number;
  if (mapping?.totalPath !== undefined) {
    const resolved = readDotPath(payload, mapping.totalPath, component, "totalPath");
    if (
      !resolved.found ||
      typeof resolved.value !== "number" ||
      !Number.isFinite(resolved.value)
    ) {
      throw new RacError(
        component,
        "RAC-HTTP-RESPONSE",
        `response from "${url}" did not contain a finite number at totalPath "${mapping.totalPath}".`,
        "Match totalPath to the numeric total count in the response JSON, or provide a custom parseResponse function.",
      );
    }
    total = resolved.value;
  } else {
    const totalCandidate =
      payload && !Array.isArray(payload) && typeof payload === "object"
        ? (payload as Record<string, unknown>).total
        : undefined;
    total =
      typeof totalCandidate === "number" && Number.isFinite(totalCandidate)
        ? totalCandidate
        : rawRows.length;
  }

  const rows = mapping?.mapRow
    ? rawRows.map((row) => mapping.mapRow!(row as Record<string, unknown>))
    : (rawRows as T[]);
  return { rows, total };
}

/**
 * Low-level HTTP `DataSource` builder shared by REST, JSON, and zm_api adapters.
 * Combines `AbortSignal`s, merges headers (`Accept: application/json` default <
 * `options.headers` < `request.headers`), converts non-2xx responses with
 * `parseError` (default `parseApiProblem`), and parses JSON rows/total.
 */
export function createHttpDataSource<T extends object>(
  options: HttpDataSourceOptions<T>,
): DataSource<T> {
  const source: DataSource<T> = async (
    query: TableQuery,
    { signal: tableSignal },
  ) => {
    const baseCombined = combineSignals([tableSignal, options.signal]);
    try {
      const resolvedHeaders =
        typeof options.headers === "function"
          ? await options.headers(query, { signal: baseCombined.signal })
          : options.headers;
      const request = await options.buildRequest(query, {
        signal: baseCombined.signal,
      });
      const requestCombined =
        request.signal && request.signal !== baseCombined.signal
          ? combineSignals([baseCombined.signal, request.signal])
          : undefined;
      const effectiveSignal = requestCombined?.signal ?? baseCombined.signal;
      try {
        const headers = mergeHeaders(resolvedHeaders, request.headers);
        const fetchImpl = options.fetch ?? globalThis.fetch;
        const response = await fetchImpl(request.url, {
          ...request.init,
          method: request.method ?? "GET",
          headers,
          body: request.body,
          signal: effectiveSignal,
        });
        const context: HttpResponseContext = {
          query,
          request,
          signal: effectiveSignal,
        };
        if (!response.ok) {
          throw await (options.parseError ?? parseApiProblem)(response, context);
        }
        const parsed = options.parseResponse
          ? await options.parseResponse(response, context)
          : await parseMappedResponse<T>(
              response,
              request.url,
              "createHttpDataSource",
            );
        if (
          !parsed ||
          !Array.isArray(parsed.rows) ||
          typeof parsed.total !== "number" ||
          !Number.isFinite(parsed.total)
        ) {
          throw new RacError(
            "createHttpDataSource",
            "RAC-HTTP-RESPONSE",
            `parseResponse for "${request.url}" must return { rows: Array, total: finite number }.`,
            "Return an object with a rows array and a finite numeric total from parseResponse.",
          );
        }
        const rows = options.mapRow
          ? parsed.rows.map((row) =>
              options.mapRow!(row as Record<string, unknown>),
            )
          : parsed.rows;
        return { rows, total: parsed.total };
      } finally {
        requestCombined?.cleanup();
      }
    } finally {
      baseCombined.cleanup();
    }
  };
  return options.capabilities
    ? withDataSourceCapabilities(source, options.capabilities)
    : source;
}
