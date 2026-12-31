import { isProductionBuild, logsDevErrors } from "./env";

/** Developer errors. UI strings stay on `userKey` and go through `config.t`. */
export class RacError extends Error {
  /** Stable id. Anchors live in docs/errors.md. */
  readonly code: string;
  /**
   * Built-in UI sentence (English source, translated by `config.t`).
   * Absent when the failure is only for the developer console.
   */
  readonly userKey?: string;
  readonly fix: string;
  constructor(
    component: string,
    code: string,
    problem: string,
    fix: string,
    userKey?: string,
  ) {
    super(racMessage(component, code, problem, fix));
    this.name = "RacError";
    this.code = code;
    this.userKey = userKey;
    this.fix = fix;
    // Vite dev: the overlay and the console both show the repair.
    // Tests assert the message themselves. Production keeps the UI translation.
    if (logsDevErrors) console.error(this.message);
  }
}

const DOCS =
  "https://github.com/Zeroman/react-auto-components/blob/main/docs/errors.md#";

/** One shape for thrown errors and dev warnings: component, fact, repair, code, doc anchor. */
export function racMessage(
  component: string,
  code: string,
  problem: string,
  fix: string,
): string {
  return `[${component}] ${problem}\nFix: ${fix}\nCode: ${code}\nDocs: ${DOCS}${code.toLowerCase()}`;
}

export interface ApiProblemInit {
  status: number;
  detail: string;
  title?: string;
  errorCode?: string;
  requestId?: string;
  retryable?: boolean;
  body?: unknown;
  /**
   * The server rejected the filter or sort, so repeating the request cannot
   * succeed. `AutoTable` offers "Clear filters" instead of "Retry".
   */
  invalidQuery?: boolean;
}

/**
 * Error for an HTTP `application/problem+json` response.
 * Branch on `errorCode` (never on `detail` wording); log/report `requestId`.
 */
export class ApiProblemError extends Error {
  readonly status: number;
  readonly errorCode?: string;
  readonly requestId?: string;
  readonly detail: string;
  readonly title?: string;
  readonly retryable?: boolean;
  readonly body?: unknown;
  readonly invalidQuery?: boolean;

  constructor(init: ApiProblemInit) {
    super(
      init.requestId
        ? `${init.detail} (request_id: ${init.requestId})`
        : init.detail,
    );
    this.name = "ApiProblemError";
    this.status = init.status;
    this.errorCode = init.errorCode;
    this.requestId = init.requestId;
    this.detail = init.detail;
    this.title = init.title;
    this.retryable = init.retryable;
    this.body = init.body;
    this.invalidQuery = init.invalidQuery;
  }
}

/** Read a non-2xx fetch Response once and convert its problem JSON into an Error. */
export async function parseApiProblem(
  response: Response,
): Promise<ApiProblemError> {
  const text = await response.text().catch(() => "");
  let body: unknown;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = undefined;
    }
  }
  const record =
    body && typeof body === "object"
      ? (body as Record<string, unknown>)
      : undefined;
  const detail =
    typeof record?.detail === "string" && record.detail
      ? record.detail
      : text.trim() ||
        `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ""}`;
  return new ApiProblemError({
    status: response.status,
    detail,
    title: typeof record?.title === "string" ? record.title : undefined,
    errorCode:
      typeof record?.error_code === "string" ? record.error_code : undefined,
    requestId:
      typeof record?.request_id === "string" ? record.request_id : undefined,
    retryable:
      typeof record?.retryable === "boolean" ? record.retryable : undefined,
    body: body ?? (text || undefined),
  });
}

/** Extract problem metadata from ApiProblemError or a plain problem object. */
export function apiProblemMeta(error: unknown): {
  errorCode?: string;
  requestId?: string;
  detail?: string;
  retryable?: boolean;
  invalidQuery?: boolean;
} {
  if (!error || typeof error !== "object") return {};
  const e = error as Record<string, unknown>;
  const errorCode =
    typeof e.errorCode === "string" && e.errorCode
      ? e.errorCode
      : typeof e.error_code === "string" && e.error_code
        ? e.error_code
        : undefined;
  const requestId =
    typeof e.requestId === "string" && e.requestId
      ? e.requestId
      : typeof e.request_id === "string" && e.request_id
        ? e.request_id
        : undefined;
  // Deprecated compatibility: the "invalid_rsql" error code still counts as the
  // marker for sources that predate `invalidQuery`.
  const invalidQuery =
    e.invalidQuery === true || errorCode === "invalid_rsql";
  return {
    ...(errorCode ? { errorCode } : {}),
    ...(requestId ? { requestId } : {}),
    ...(typeof e.detail === "string" ? { detail: e.detail } : {}),
    ...(typeof e.retryable === "boolean" ? { retryable: e.retryable } : {}),
    ...(invalidQuery ? { invalidQuery } : {}),
  };
}

const seen = new Set<string>();

/** `console.warn` once per problem. No-op in production. */
export function devWarn(
  component: string,
  code: string,
  problem: string,
  fix: string,
) {
  if (isProductionBuild) return;
  const key = `${code}\0${problem}`;
  if (seen.has(key)) return;
  seen.add(key);
  console.warn(racMessage(component, code, problem, fix));
}

export function resetDevWarnings() {
  seen.clear();
}

/** What a bad value looks like in a warning. Not a serialized payload. */
export function valueKind(value: unknown): string {
  if (Array.isArray(value)) return `array(length=${value.length})`;
  if (value === null) return "null";
  return typeof value;
}

/** Translated UI text for a caught error. RacError uses `userKey`; anything else uses `error.message`. */
export function userText(
  tr: (message: string, values?: readonly unknown[]) => string,
  error: unknown,
): string {
  if (error instanceof RacError && error.userKey) return tr(error.userKey);
  return tr(error instanceof Error ? error.message : String(error));
}
