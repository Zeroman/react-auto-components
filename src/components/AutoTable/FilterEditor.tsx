import { useState } from "react";
import { useAutoText } from "../../core/i18n";
import type { AutoColumn } from "./types";
import type { QueryNode } from "../../core/query";
import {
  allowedLogicalOperators,
  defaultFilterOperator,
  filterOperators,
  filterableColumns,
  isNumericColumn,
  type FilterRuleOptions,
} from "./filterRules";

function defaultValueForOperator(operator: string): unknown {
  if (operator === "between") return ["", ""];
  if (operator === "in" || operator === "notIn") return [];
  if (operator === "isNull" || operator === "isNotNull") return null;
  return "";
}

function formatConditionValue(operator: string, value: unknown): string {
  if (Array.isArray(value)) {
    if (
      operator === "between" &&
      value.length === 2 &&
      value.every((v) => v == null || v === "")
    )
      return "";
    return value.join(",");
  }
  return String(value ?? "");
}

export function FilterEditor<T extends object>({
  columns,
  value,
  onChange,
  filterRules,
}: {
  columns: readonly AutoColumn<T>[];
  value: QueryNode;
  onChange: (value: QueryNode) => void;
  filterRules?: FilterRuleOptions;
}) {
  const tr = useAutoText();
  const [drafts, setDrafts] = useState<
    Record<number, { value: string; source: string }>
  >({});
  const clearDraft = (index: number) =>
    setDrafts((prev) => {
      if (!(index in prev)) return prev;
      const next = { ...prev };
      delete next[index];
      return next;
    });
  const shiftDraftsAfterRemove = (index: number) =>
    setDrafts((prev) => {
      const next: Record<number, { value: string; source: string }> = {};
      for (const [k, entry] of Object.entries(prev)) {
        const i = Number(k);
        if (i < index) next[i] = entry;
        else if (i > index) next[i - 1] = entry;
      }
      return next;
    });
  const editable = filterableColumns(columns);
  const selectableColumns = editable.filter(
    (c) => filterOperators(c, filterRules).length > 0,
  );
  const logicalOps = allowedLogicalOperators(filterRules);
  const labels: Record<string, string> = {
    eq: tr("Equals"),
    ne: tr("Not equal"),
    gt: tr("Greater than"),
    ge: tr("At least"),
    lt: tr("Less than"),
    le: tr("At most"),
    contains: tr("Contains"),
    in: tr("In"),
    notIn: tr("Not in"),
    between: tr("Between"),
    isNull: tr("Is empty"),
    isNotNull: tr("Is not empty"),
  };
  const group =
    value.kind === "group"
      ? value
      : {
          kind: "group" as const,
          operator: "and" as const,
          children: [value],
        };
  const visibleLogicalOps = logicalOps.includes(group.operator)
    ? logicalOps
    : [group.operator, ...logicalOps];
  const change = (index: number, node: QueryNode) =>
    onChange({
      ...group,
      children: group.children.map((c, i) => (i === index ? node : c)),
    });
  return (
    <div className="auto-filter-editor">
      <div className="auto-settings-card-head">
        <div className="auto-filter-editor-head">
          <span className="auto-settings-card-title">
            {tr("Filter conditions")}
          </span>
          <label className="auto-settings-inline-field">
            <span>{tr("Match")}</span>
            <select
              aria-label={tr("Match")}
              value={group.operator}
              disabled={visibleLogicalOps.length <= 1}
              onChange={(e) =>
                onChange({
                  ...group,
                  operator: e.target.value as "and" | "or",
                })
              }
            >
              {visibleLogicalOps.includes("and") && (
                <option value="and">{tr("Match all")}</option>
              )}
              {visibleLogicalOps.includes("or") && (
                <option value="or">{tr("Match any")}</option>
              )}
            </select>
          </label>
        </div>
        <button
          data-rac-button=""
          type="button"
          disabled={selectableColumns.length === 0}
          onClick={() => {
            const first = selectableColumns[0];
            if (!first) return;
            const operator = defaultFilterOperator(first, filterRules);
            if (!operator) return;
            onChange({
              ...group,
              children: [
                ...group.children,
                {
                  kind: "condition",
                  field: first.key,
                  operator,
                  value: defaultValueForOperator(operator),
                },
              ],
            });
          }}
        >
          {tr("Add condition")}
        </button>
      </div>

      {group.children.length === 0 ? (
        <p className="auto-settings-empty">
          {tr("No filter conditions. Showing all rows.")}
        </p>
      ) : (
        <div className="auto-settings-rules">
          {group.children.map((node, index) =>
            node.kind === "group" ? (
              <div
                className="auto-setting-row auto-setting-filter-row"
                data-nested="true"
                key={index}
              >
                <span className="auto-setting-nested">
                  {tr("Nested group (edit it in advanced mode)")}
                </span>
                <button
                  data-rac-button=""
                  type="button"
                  className="auto-settings-danger-btn"
                  onClick={() => {
                    shiftDraftsAfterRemove(index);
                    onChange({
                      ...group,
                      children: group.children.filter((_, i) => i !== index),
                    });
                  }}
                >
                  {tr("Remove")}
                </button>
              </div>
            ) : (
              <div
                className="auto-setting-row auto-setting-filter-row"
                key={index}
              >
                <select
                  aria-label={tr("Filter field {0}", [index + 1])}
                  value={node.field}
                  onChange={(e) => {
                    clearDraft(index);
                    const nextColumn = selectableColumns.find(
                      (c) => c.key === e.target.value,
                    );
                    const ops = filterOperators(nextColumn, filterRules);
                    const operator = ops.includes(node.operator)
                      ? node.operator
                      : ops.includes("eq")
                        ? "eq"
                        : (ops[0] ?? node.operator);
                    change(index, {
                      ...node,
                      field: e.target.value,
                      operator,
                      value: defaultValueForOperator(operator),
                    });
                  }}
                >
                  {!selectableColumns.some((c) => c.key === node.field) && (
                    <option value={node.field}>
                      {columns.find((c) => c.key === node.field)?.label ??
                        node.field}
                    </option>
                  )}
                  {selectableColumns.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label ?? c.key}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={tr("Filter operator {0}", [index + 1])}
                  value={node.operator}
                  onChange={(e) => {
                    clearDraft(index);
                    const operator = e.target.value as typeof node.operator;
                    change(index, {
                      ...node,
                      operator,
                      value: defaultValueForOperator(operator),
                    });
                  }}
                >
                  {(() => {
                    const column = columns.find((c) => c.key === node.field);
                    const ops = filterOperators(column, filterRules);
                    const visible = ops.includes(node.operator)
                      ? ops
                      : [node.operator, ...ops];
                    return visible.map((op) => (
                      <option key={op} value={op}>
                        {labels[op] ?? op}
                      </option>
                    ));
                  })()}
                </select>
                {node.operator !== "isNull" && node.operator !== "isNotNull" ? (
                  (() => {
                    const serialized = formatConditionValue(
                      node.operator,
                      node.value,
                    );
                    const draft = drafts[index];
                    const display =
                      draft && draft.source === serialized
                        ? draft.value
                        : serialized;
                    return (
                      <input
                        aria-label={tr("Filter value {0}", [index + 1])}
                        placeholder={
                          node.operator === "between"
                            ? tr("Min, max")
                            : node.operator === "in" ||
                                node.operator === "notIn"
                              ? tr("Value 1, value 2")
                              : tr("Value")
                        }
                        value={display}
                        onBlur={() => clearDraft(index)}
                        onChange={(e) => {
                          const raw = e.target.value;
                          const column = columns.find(
                            (c) => c.key === node.field,
                          );
                          const numeric = isNumericColumn(column);
                          const parse = (s: string) => {
                            if (!numeric) return s;
                            if (s.trim() === "") return "";
                            // A half-typed or non-numeric value stays a string so no
                            // NaN reaches matchesQuery or serializeRsql. Submit validation
                            // catches invalid numbers before a remote request is made.
                            const n = Number(s);
                            return Number.isFinite(n) ? n : s;
                          };
                          const nextValue =
                            node.operator === "between"
                              ? (() => {
                                  if (raw === "") return ["", ""];
                                  const parts = raw
                                    .split(",")
                                    .slice(0, 2)
                                    .map(parse);
                                  if (parts.length === 1) parts.push("");
                                  return parts;
                                })()
                              : node.operator === "in" ||
                                  node.operator === "notIn"
                                ? raw
                                    .split(",")
                                    .filter((s) => s.trim() !== "")
                                    .map((s) => parse(numeric ? s.trim() : s))
                                : parse(raw);
                          setDrafts((prev) => ({
                            ...prev,
                            [index]: {
                              value: raw,
                              source: formatConditionValue(
                                node.operator,
                                nextValue,
                              ),
                            },
                          }));
                          change(index, {
                            ...node,
                            value: nextValue,
                          });
                        }}
                      />
                    );
                  })()
                ) : (
                  <span className="auto-setting-value-spacer" />
                )}
                <button
                  data-rac-button=""
                  type="button"
                  className="auto-settings-danger-btn"
                  onClick={() => {
                    shiftDraftsAfterRemove(index);
                    onChange({
                      ...group,
                      children: group.children.filter((_, i) => i !== index),
                    });
                  }}
                >
                  {tr("Remove")}
                </button>
              </div>
            ),
          )}
        </div>
      )}
    </div>
  );
}
