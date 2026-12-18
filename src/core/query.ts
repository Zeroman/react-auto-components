import { RacError, devWarn, valueKind } from "./errors";
import { matchOperators, type SearchConfig, type MatchOperator } from "./types";

/**
 * Filter tree shared by search panels and tables.
 * A `"between"` condition's `value` must be a two-item array. `"in"` must be an array.
 * `isQueryNode` rejects other shapes before they are evaluated.
 */
export type QueryNode =
  | {
      kind: "condition";
      field: string;
      operator: MatchOperator;
      value: unknown;
      ignoreCase?: boolean;
    }
  | { kind: "group"; operator: "and" | "or"; children: readonly QueryNode[] };
export const emptyQuery: QueryNode = {
  kind: "group",
  operator: "and",
  children: [],
};
/**
 * The search slice of a field. `buildQuery` reads only these props.
 * `match: "between"` expects the form value to be `[from, to]`. A scalar warns in dev and does not match rows.
 */
export interface SearchField {
  name?: string;
  /** Field widget. `daterange`/`datetimerange` default to `match: "between"`. */
  type?: string;
  search?: SearchConfig;
}
const isEmptyRange = (v: unknown[]): boolean =>
  v.length > 0 && v.every((x) => x == null || x === "");
const openBound = (v: unknown) => (v == null || v === "" ? null : v);
export function buildQuery(
  values: object,
  fields: readonly SearchField[],
): QueryNode {
  const children: QueryNode[] = [];
  for (const f of fields) {
    if (!f.name) continue;
    const v = (values as Record<string, unknown>)[f.name];
    const s = f.search;
    const match = s?.match;
    const ignoreCase = s?.ignoreCase;
    const includeNull = s?.includeNull;
    const searchFields = s?.searchFields;
    // Effective operator decides emptiness: a fully open range is a no-op for
    // "between", but ordinary in-lists keep null / "" selections.
    const operator =
      match ??
      (f.type === "daterange" || f.type === "datetimerange"
        ? "between"
        : Array.isArray(v)
          ? "in"
          : "eq");
    if (
      match !== "isNull" &&
      match !== "isNotNull" &&
      (v === undefined ||
        v === null ||
        v === "" ||
        (Array.isArray(v) &&
          (!v.length || (operator === "between" && isEmptyRange(v)))))
    )
      continue;
    const value =
      operator === "between" && Array.isArray(v) ? v.map(openBound) : v;
    if (operator === "between" && !(Array.isArray(v) && v.length === 2)) {
      devWarn(
        "AutoSearch",
        "RAC-FIELD-BETWEEN",
        `field "${f.name}" match="between" received ${valueKind(v)}, not a two-item array.`,
        "Store [from, to] on this field. Use null for an open bound. Scalar values do not match rows and serializeRsql rejects them.",
      );
    }
    const conditions: QueryNode[] = (searchFields ?? [f.name]).map((field) => {
      const node: QueryNode = {
        kind: "condition",
        field,
        operator,
        value,
        ignoreCase,
      };
      return includeNull
        ? {
            kind: "group",
            operator: "or",
            children: [
              node,
              { kind: "condition", field, operator: "isNull", value: null },
            ],
          }
        : node;
    });
    children.push(
      conditions.length === 1
        ? conditions[0]
        : { kind: "group", operator: "or", children: conditions },
    );
  }
  return { kind: "group", operator: "and", children };
}
export function matchesQuery(row: object, q: QueryNode): boolean {
  if (q.kind === "group")
    return q.operator === "and"
      ? q.children.every((c) => matchesQuery(row, c))
      : q.children.some((c) => matchesQuery(row, c));
  const raw = (row as Record<string, unknown>)[q.field];
  const normalize = (v: unknown) =>
    q.ignoreCase && typeof v === "string" ? v.toLocaleLowerCase() : v;
  const a = normalize(raw),
    b = normalize(q.value);
  switch (q.operator) {
    case "isNull":
      return raw == null;
    case "isNotNull":
      return raw != null;
    case "ne":
      return a != null && b != null && !Object.is(a, b);
    case "gt":
      return a != null && b != null && a > b;
    case "ge":
      return a != null && b != null && a >= b;
    case "lt":
      return a != null && b != null && a < b;
    case "le":
      return a != null && b != null && a <= b;
    case "notIn":
      return (
        a != null &&
        Array.isArray(q.value) &&
        !q.value.some((v) => Object.is(a, normalize(v)))
      );
    case "eq":
      return Object.is(a, b);
    case "contains":
      return a != null && String(a).includes(String(b));
    case "in":
      return (
        Array.isArray(q.value) &&
        q.value.some((v) => Object.is(a, normalize(v)))
      );
    case "between": {
      if (!Array.isArray(q.value)) return false;
      const lo = openBound(q.value[0]);
      const hi = openBound(q.value[1]);
      // A fully open range constrains nothing.
      if (lo == null && hi == null) return true;
      return (
        raw != null && (lo == null || raw >= lo) && (hi == null || raw <= hi)
      );
    }
  }
}
export function serializeRsql(q: QueryNode): string {
  if (q.kind === "group") {
    const parts = q.children.map(serializeRsql).filter(Boolean);
    return parts.length > 1
      ? `(${parts.join(q.operator === "and" ? ";" : ",")})`
      : (parts[0] ?? "");
  }
  if (!/^[\w.]+$/.test(q.field))
    throw new RacError(
      "serializeRsql",
      "RAC-QUERY-FIELD",
      `field "${q.field}" is not a safe RSQL identifier.`,
      "Use only letters, digits, underscore, and dots (regular expression /^[\\w.]+$/). Rename the column or map it before serializing.",
    );
  const quote = (v: unknown) =>
    typeof v === "string"
      ? `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`
      : String(v);
  if (q.operator === "isNull") return `${q.field}==null`;
  if (q.operator === "isNotNull") return `${q.field}!=null`;
  if (q.operator === "ne") return `${q.field}!=${quote(q.value)}`;
  if (["gt", "ge", "lt", "le"].includes(q.operator))
    return `${q.field}=${q.operator}=${quote(q.value)}`;
  if (q.operator === "in" || q.operator === "notIn")
    return `${q.field}=${q.operator === "in" ? "in" : "out"}=(${(Array.isArray(q.value) ? q.value : []).map(quote).join(",")})`;
  if (q.operator === "between") {
    if (!Array.isArray(q.value) || q.value.length !== 2)
      throw new RacError(
        "serializeRsql",
        "RAC-QUERY-BETWEEN",
        `field "${q.field}" has match="between" with ${valueKind(q.value)}; a between condition needs a two-item [from, to] array.`,
        "Store [from, to] (either side may be null for an open range) on this field, or clear the value so the condition is omitted from the query.",
      );
    const a = openBound(q.value[0]);
    const b = openBound(q.value[1]);
    // A fully open range serializes to nothing.
    if (a == null && b == null) return "";
    if (a == null) return `${q.field}=le=${quote(b)}`;
    if (b == null) return `${q.field}=ge=${quote(a)}`;
    return `(${q.field}=ge=${quote(a)};${q.field}=le=${quote(b)})`;
  }
  return `${q.field}${q.operator === "contains" ? (q.ignoreCase ? "=ilike=" : "=like=") : "=="}${quote(q.value)}`;
}

/** Validate persisted/untrusted query shapes before evaluating them. */
export function isQueryNode(
  value: unknown,
  keys?: readonly string[],
  depth = 0,
): value is QueryNode {
  if (!value || typeof value !== "object" || depth > 32) return false;
  const n = value as Record<string, unknown>;
  if (n.kind === "group")
    return (
      (n.operator === "and" || n.operator === "or") &&
      Array.isArray(n.children) &&
      n.children.length <= 1000 &&
      n.children.every((c) => isQueryNode(c, keys, depth + 1))
    );
  if (
    n.kind !== "condition" ||
    typeof n.field !== "string" ||
    (keys && !keys.includes(n.field))
  )
    return false;
  if (!matchOperators.includes(n.operator as MatchOperator)) return false;
  if (n.operator === "in" || n.operator === "notIn")
    return Array.isArray(n.value);
  if (n.operator === "between")
    return Array.isArray(n.value) && n.value.length === 2;
  return true;
}
