import { RacError } from "../../core/errors";
import type {
  DataSourceCapabilities,
  LogicalOperator,
  SortCapability,
} from "../../core/capabilities";
import { compactQuery, type QueryNode } from "../../core/query";
import type { MatchOperator } from "../../core/types";
import type { AutoColumn, TableSort } from "./types";

const allOperators: readonly MatchOperator[] = [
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

const allLogicalOperators: readonly LogicalOperator[] = ["and", "or"];

export type FilterRuleOptions = DataSourceCapabilities;

export function isNumericColumn<T extends object>(
  column?: AutoColumn<T>,
): boolean {
  return (
    column?.type === "number" ||
    column?.type === "percentage" ||
    column?.type === "progress"
  );
}

/** Columns that may appear in the settings filter editor. */
export function filterableColumns<T extends object>(
  columns: readonly AutoColumn<T>[],
): readonly AutoColumn<T>[] {
  return columns.filter((c) => c.filterable !== false);
}

/** Logical group operators allowed by the current data source capabilities. */
export function allowedLogicalOperators(
  options?: FilterRuleOptions,
): readonly LogicalOperator[] {
  if (options?.logicalOperators === undefined) return allLogicalOperators;
  return allLogicalOperators.filter((op) =>
    options.logicalOperators!.includes(op),
  );
}

/** Sort capability allowed by the current data source. */
export function sortCapability(options?: FilterRuleOptions): SortCapability {
  return options?.sort ?? "multi";
}

/**
 * Operators available for a column in the filter UI.
 * Intersects data source `options.operators` (when declared) with column type
 * rules: numeric/date/datetime columns omit `contains`, and date/datetime
 * columns omit `in`/`notIn` only when `options.forbidDateIn` is true.
 */
export function filterOperators<T extends object>(
  column?: AutoColumn<T>,
  options?: FilterRuleOptions,
): readonly MatchOperator[] {
  let ops =
    options?.operators !== undefined
      ? allOperators.filter((op) => options.operators!.includes(op))
      : allOperators;
  if (isNumericColumn(column)) ops = ops.filter((op) => op !== "contains");
  if (column?.type === "date" || column?.type === "datetime")
    ops = ops.filter(
      (op) =>
        op !== "contains" &&
        (!options?.forbidDateIn || (op !== "in" && op !== "notIn")),
    );
  return ops;
}

/** Default operator chosen when adding a condition or switching columns. */
export function defaultFilterOperator<T extends object>(
  column?: AutoColumn<T>,
  options?: FilterRuleOptions,
): MatchOperator | undefined {
  const ops = filterOperators(column, options);
  if (ops.includes("contains")) return "contains";
  if (ops.includes("eq")) return "eq";
  return ops[0];
}

const decimalText = (v: string) =>
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(v.trim());

function isValidNumericValue(v: unknown): boolean {
  if (v == null || v === "") return true;
  if (typeof v === "number") return Number.isFinite(v);
  return typeof v === "string" && decimalText(v);
}

/**
 * Clean form-draft empty conditions and reject values, fields, operators, or
 * logical groups that the table or current data source cannot apply safely.
 * Throws RacError on invalid input.
 */
export function prepareFilterForSubmit<T extends object>(
  query: QueryNode,
  columns: readonly AutoColumn<T>[],
  options?: FilterRuleOptions,
): QueryNode {
  const logicalOps = allowedLogicalOperators(options);
  const checkLogicalGroups = (node: QueryNode): void => {
    if (node.kind !== "group") return;
    if (!logicalOps.includes(node.operator)) {
      throw new RacError(
        "AutoTable",
        "RAC-QUERY-UNSUPPORTED",
        `logical "${node.operator}" group is not supported by the current data source.`,
        'Switch the filter group to "Match all" (AND), or use a data source that supports OR groups.',
      );
    }
    node.children.forEach(checkLogicalGroups);
  };
  checkLogicalGroups(query);

  const cleaned = compactQuery(query);
  const editable = new Map(
    filterableColumns(columns).map((c) => [c.key as string, c]),
  );
  const check = (node: QueryNode): void => {
    if (node.kind === "group") {
      if (!logicalOps.includes(node.operator)) {
        throw new RacError(
          "AutoTable",
          "RAC-QUERY-UNSUPPORTED",
          `logical "${node.operator}" group is not supported by the current data source.`,
          'Switch the filter group to "Match all" (AND), or use a data source that supports OR groups.',
        );
      }
      node.children.forEach(check);
      return;
    }
    const column = editable.get(node.field);
    if (!column)
      throw new RacError(
        "AutoTable",
        "RAC-QUERY-FIELD",
        `field "${node.field}" is not a filterable table column.`,
        "Remove the condition or use a filterable column backed by a queryable server field.",
      );
    if (
      options?.operators !== undefined &&
      !options.operators.includes(node.operator)
    ) {
      throw new RacError(
        "AutoTable",
        "RAC-QUERY-UNSUPPORTED",
        `operator "${node.operator}" is not supported by the current data source for column "${node.field}".`,
        "Choose a supported operator for this data source, configure the data source options, or switch to a data source that supports it.",
      );
    }
    if (!filterOperators(column, options).includes(node.operator))
      throw new RacError(
        "AutoTable",
        "RAC-QUERY-VALUE",
        `operator "${node.operator}" is not supported for column "${node.field}".`,
        options?.forbidDateIn &&
          (column.type === "date" || column.type === "datetime")
          ? "Use range or comparison operators: this data source does not support in/notIn on date and datetime columns."
          : "Use contains only on text columns.",
      );
    if (
      isNumericColumn(column) &&
      node.operator !== "isNull" &&
      node.operator !== "isNotNull"
    ) {
      const values =
        node.operator === "in" ||
        node.operator === "notIn" ||
        node.operator === "between"
          ? Array.isArray(node.value)
            ? node.value
            : [node.value]
          : [node.value];
      if (!values.every(isValidNumericValue))
        throw new RacError(
          "AutoTable",
          "RAC-QUERY-VALUE",
          `field "${node.field}" expects numeric filter values.`,
          "Enter numbers only (or clear the input to omit the condition) before applying the filter.",
        );
    }
  };
  check(cleaned);
  return cleaned;
}

/** Validate sort rules against the current data source's sort capability. */
export function prepareSortForSubmit<T extends object>(
  sort: readonly TableSort[],
  _columns: readonly AutoColumn<T>[],
  options?: FilterRuleOptions,
): TableSort[] {
  const mode = sortCapability(options);
  if (mode === "none" && sort.length > 0) {
    throw new RacError(
      "AutoTable",
      "RAC-QUERY-UNSUPPORTED",
      "sorting is disabled for the current data source.",
      "Remove the sort rules before applying settings, or enable sorting on the data source.",
    );
  }
  if (mode === "single" && sort.length > 1) {
    throw new RacError(
      "AutoTable",
      "RAC-QUERY-UNSUPPORTED",
      `the current data source supports at most one sort column, but ${sort.length} sort rules are configured.`,
      "Keep at most one sort rule before applying settings, or configure multi-column sorting on the data source.",
    );
  }
  return [...sort];
}
