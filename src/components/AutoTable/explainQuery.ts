import type { DataSourceCapabilities } from "../../core/capabilities";
import { RacError } from "../../core/errors";
import {
  compactQuery,
  emptyQuery,
  isQueryNode,
  type QueryNode,
} from "../../core/query";
import type { QueryPreflight } from "../../internal/queryPreflight";
import { prepareFilterForSubmit, prepareSortForSubmit } from "./filterRules";
import type { AutoColumn, TableSort } from "./types";

function invalid(fix: string, code = "RAC-QUERY-VALUE") {
  return { supported: false as const, code, fix };
}

/** Check a standalone settings draft without consulting the active filter or sort. */
export function prepareTableProposal<T extends object>(
  candidate: unknown,
  columns: readonly AutoColumn<T>[],
  rules: DataSourceCapabilities,
  pageSize: number,
  preflight?: QueryPreflight,
) {
  if (
    !candidate ||
    typeof candidate !== "object" ||
    Array.isArray(candidate) ||
    !Object.keys(candidate).length ||
    Object.keys(candidate).some((key) => key !== "filter" && key !== "sort")
  )
    return invalid("Provide a JSON object with filter or sort.");
  const { filter = emptyQuery, sort = [] } = candidate as {
    filter?: unknown;
    sort?: unknown;
  };
  if (
    !Array.isArray(sort) ||
    sort.length > 300 ||
    !sort.every(
      (s): s is TableSort =>
        s &&
        typeof s.id === "string" &&
        typeof s.desc === "boolean" &&
        Object.keys(s).length === 2,
    )
  )
    return invalid(
      "Use up to 300 sort entries with a column id and boolean desc.",
    );
  const sortable = new Set<string>(
    columns.filter((c) => c.sortable !== false).map((c) => c.key),
  );
  if (sort.some((s) => !sortable.has(s.id)))
    return invalid(
      "Use visible sortable columns from table state.",
      "RAC-QUERY-FIELD",
    );
  if (new Set(sort.map((s) => s.id)).size !== sort.length)
    return invalid("Use each sort column only once.");
  if (!isQueryNode(filter))
    return invalid("Provide a valid QueryNode with correctly shaped values.");
  const fields = new Set<string>(
    columns.filter((c) => c.filterable !== false).map((c) => c.key),
  );
  let count = 0;
  function check(node: QueryNode): ReturnType<typeof invalid> | undefined {
    if (++count > 300) return invalid("Use at most 300 filter nodes.");
    if (node.kind === "group") {
      if (!node.children.length && (count !== 1 || node.operator !== "and"))
        return invalid(
          "Remove empty groups or use a single empty AND group to clear filters.",
        );
      for (const child of node.children) {
        const issue = check(child);
        if (issue) return issue;
      }
      return;
    }
    if (
      Object.keys(node).some(
        (key) =>
          !["kind", "field", "operator", "value", "ignoreCase"].includes(key),
      )
    )
      return invalid("Remove unknown condition properties.");
    if (!fields.has(node.field))
      return invalid(
        "Use visible filterable columns from table state.",
        "RAC-QUERY-FIELD",
      );
    if (node.ignoreCase !== undefined && typeof node.ignoreCase !== "boolean")
      return invalid("Use a boolean for ignoreCase.");
    if (compactQuery(node).kind !== "condition")
      return invalid(
        "Provide a value or remove the empty condition that settings would omit.",
      );
  }
  const issue = check(filter);
  if (issue) return issue;
  try {
    const next = {
      pageIndex: 0,
      pageSize,
      sort: prepareSortForSubmit(sort, columns, rules),
      filter: prepareFilterForSubmit(filter, columns, rules),
    };
    const error = preflight?.(next);
    if (error) throw error;
    return {
      supported: true as const,
      checked: preflight ? "rest" : "settings",
      next,
    };
  } catch (error) {
    if (!(error instanceof RacError)) throw error;
    // The full message may include mapped server names. Return only repair guidance.
    return invalid(error.fix, error.code);
  }
}
