import { AutoTip } from "../../internal/AutoTip";
import type { TipConfig } from "../../core/tip";
import { useAutoText } from "../../core/i18n";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Popover } from "../../internal/Popover";
import {
  filterOperators,
  sortCapability,
  type FilterRuleOptions,
} from "./filterRules";
import type { AutoColumn, TableSort } from "./types";
import type { QueryNode } from "../../core/query";
export function updateColumnFilter(
  query: QueryNode,
  field: string,
  values: unknown[],
  operator: "in" | "eq" = "in",
): QueryNode {
  const children =
    query.kind === "group" && query.operator === "and"
      ? query.children
      : query.kind === "group" && query.children.length === 0
        ? []
        : [query];
  return {
    kind: "group",
    operator: "and",
    children: [
      ...children.filter((c) => !(c.kind === "condition" && c.field === field)),
      ...(values.length
        ? [
            {
              kind: "condition" as const,
              field,
              operator,
              value: operator === "eq" ? values[0] : values,
            },
          ]
        : []),
    ],
  };
}
function ColumnFilter<T extends object>({
  column,
  rows,
  query,
  onChange,
  filterRules,
}: {
  column: AutoColumn<T>;
  rows: readonly T[];
  query: QueryNode;
  onChange: (q: QueryNode) => void;
  filterRules?: FilterRuleOptions;
}) {
  const tr = useAutoText();
  const [search, setSearch] = useState("");
  const ops = filterOperators(column, filterRules);
  const allowIn = ops.includes("in");
  const allowEq = ops.includes("eq");
  const canSelect = allowIn || allowEq;
  const children =
    query.kind === "group" && query.operator === "and"
      ? query.children
      : [query];
  const condition = children.find(
    (c) => c.kind === "condition" && c.field === column.key,
  );
  const selected =
    condition?.kind === "condition"
      ? condition.operator === "in" && Array.isArray(condition.value)
        ? condition.value
        : condition.operator === "eq"
          ? [condition.value]
          : []
      : [];
  const options =
    column.options ??
    [...new Set(rows.map((r) => r[column.key]))].map((value) => ({
      value,
      label: String(value ?? tr("Empty")),
    }));
  return (
    <div className="auto-filter-options">
      {canSelect && (
        <input
          aria-label={tr("Search filter options")}
          placeholder={tr("Search options")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <button
        data-rac-button=""
        type="button"
        onClick={() => onChange(updateColumnFilter(query, column.key, []))}
      >
        {tr("Clear this column filter")}
      </button>
      {canSelect &&
        options
          .filter((o) =>
            o.label.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
          )
          .map((o, i) => {
            const isSelected = selected.some((v) => Object.is(v, o.value));
            return (
              <label className="auto-setting-row" key={i}>
                <input
                  type={allowIn ? "checkbox" : "radio"}
                  name={allowIn ? undefined : `rac-col-filter-${column.key}`}
                  checked={isSelected}
                  onClick={() => {
                    if (!allowIn && isSelected) {
                      onChange(updateColumnFilter(query, column.key, []));
                    }
                  }}
                  onChange={(e) =>
                    onChange(
                      updateColumnFilter(
                        query,
                        column.key,
                        allowIn
                          ? e.target.checked
                            ? [...selected, o.value]
                            : selected.filter((v) => !Object.is(v, o.value))
                          : [o.value],
                        allowIn ? "in" : "eq",
                      ),
                    )
                  }
                />
                {o.label}
                <small>
                  {rows.filter((r) => Object.is(r[column.key], o.value)).length}
                </small>
              </label>
            );
          })}
    </div>
  );
}
export function TableHeader<T extends object>({
  columns,
  headerProps,
  tipComponent,
  rows,
  sort,
  filter,
  onSort,
  onFilter,
  onResize,
  style,
  hasActions,
  actionWidth,
  allSelected,
  indeterminate,
  onSelectAll,
  selection = true,
  selectionDisabled,
  resizable = true,
  onReorder,
  reorderable = true,
  pin,
  filterRules,
}: TipConfig & {
  headerProps?: { className: string; style?: CSSProperties };
  columns: readonly AutoColumn<T>[];
  /** Effective pins (settings layout). Falls back to the static column pin. */
  pin?: Record<string, "left" | "right" | null | undefined>;
  rows: readonly T[];
  sort: TableSort[];
  filter: QueryNode;
  filterRules?: FilterRuleOptions;
  onSort: (sort: TableSort[]) => void;
  onFilter: (query: QueryNode) => void;
  onResize: (key: string, width: number) => void;
  onReorder?: (
    fromKey: string,
    toKey: string,
    position: "before" | "after",
  ) => void;
  reorderable?: boolean;
  style: (column: AutoColumn<T>) => CSSProperties;
  hasActions: boolean;
  actionWidth?: number;
  allSelected: boolean;
  indeterminate?: boolean;
  onSelectAll: (value: boolean) => void;
  selection?: boolean;
  selectionDisabled?: boolean;
  resizable?: boolean;
}) {
  const tr = useAutoText();
  const checkRef = useRef<HTMLInputElement>(null);
  // Settings layout stores explicit `null` for "not pinned"; absent keys fall
  // back to the static column pin.
  const pinOf = (column: AutoColumn<T>) =>
    pin && column.key in pin ? (pin[column.key] ?? null) : (column.pin ?? null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);
  const [dropPosition, setDropPosition] = useState<"before" | "after">(
    "before",
  );
  useEffect(() => {
    if (checkRef.current) {
      checkRef.current.indeterminate = !allSelected && !!indeterminate;
    }
  }, [allSelected, indeterminate]);
  const filterChildren =
    filter.kind === "group" && filter.operator === "and"
      ? filter.children
      : [filter];
  const sortMode = sortCapability(filterRules);
  return (
    <thead {...headerProps}>
      <tr>
        {selection && (
          <th
            className="auto-table-cell-selection"
            style={{
              width: 44,
            }}
          >
            <input
              ref={checkRef}
              type="checkbox"
              aria-label={tr("Select current page")}
              disabled={selectionDisabled}
              checked={allSelected}
              onChange={(e) => onSelectAll(e.target.checked)}
            />
          </th>
        )}
        {columns.map((c) => {
          const activeSort = sort.find((s) => s.id === c.key);
          const isFiltered = filterChildren.some(
            (node) => node.kind === "condition" && node.field === c.key,
          );
          const colOps = filterOperators(c, filterRules);
          const canHeaderFilter =
            colOps.includes("in") || colOps.includes("eq");
          const isDraggable = Boolean(reorderable && c.reorderable !== false);
          const isDragging = draggingKey === c.key;
          const isDropTarget = dragOverKey === c.key && draggingKey !== c.key;
          return (
            <th
              key={c.key}
              data-column-key={c.key}
              style={style(c)}
              className={
                [
                  isDraggable ? "auto-th-draggable" : undefined,
                  isDragging ? "auto-th-dragging" : undefined,
                  isDropTarget
                    ? dropPosition === "before"
                      ? "auto-drop-before"
                      : "auto-drop-after"
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(" ") || undefined
              }
              aria-sort={
                activeSort
                  ? activeSort.desc
                    ? "descending"
                    : "ascending"
                  : "none"
              }
              draggable={isDraggable ? true : undefined}
              onDragStart={
                isDraggable
                  ? (e) => {
                      e.dataTransfer.setData("text/plain", c.key);
                      e.dataTransfer.effectAllowed = "move";
                      setDraggingKey(c.key);
                    }
                  : undefined
              }
              onDragOver={
                isDraggable
                  ? (e) => {
                      if (!draggingKey || draggingKey === c.key) return;
                      const draggingCol = columns.find(
                        (col) => col.key === draggingKey,
                      );
                      if (draggingCol && pinOf(draggingCol) !== pinOf(c)) {
                        return;
                      }
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      const rect = e.currentTarget.getBoundingClientRect();
                      const pos =
                        e.clientX < rect.left + rect.width / 2
                          ? "before"
                          : "after";
                      if (dragOverKey !== c.key || dropPosition !== pos) {
                        setDragOverKey(c.key);
                        setDropPosition(pos);
                      }
                    }
                  : undefined
              }
              onDragLeave={
                isDraggable
                  ? (e) => {
                      if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                        if (dragOverKey === c.key) {
                          setDragOverKey(null);
                        }
                      }
                    }
                  : undefined
              }
              onDrop={
                isDraggable
                  ? (e) => {
                      e.preventDefault();
                      const fromKey =
                        e.dataTransfer.getData("text/plain") || draggingKey;
                      if (fromKey && fromKey !== c.key && onReorder) {
                        const draggingCol = columns.find(
                          (col) => col.key === fromKey,
                        );
                        if (!draggingCol || pinOf(draggingCol) === pinOf(c)) {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const pos =
                            e.clientX < rect.left + rect.width / 2
                              ? "before"
                              : "after";
                          onReorder(fromKey, c.key, pos);
                        }
                      }
                      setDraggingKey(null);
                      setDragOverKey(null);
                    }
                  : undefined
              }
              onDragEnd={
                isDraggable
                  ? () => {
                      setDraggingKey(null);
                      setDragOverKey(null);
                    }
                  : undefined
              }
            >
              <div
                className="auto-column-heading"
                data-align={c.align}
                style={{
                  justifyContent:
                    c.align === "right"
                      ? "flex-end"
                      : c.align === "center"
                        ? "center"
                        : "flex-start",
                }}
              >
                {isDraggable && (
                  <span
                    className="auto-drag-grip"
                    aria-hidden="true"
                    title={tr("Drag to reorder")}
                  >
                    ⋮⋮
                  </span>
                )}
                {c.header ??
                  (c.sortable === false ? (
                    <span className="auto-static-heading">
                      {c.label ?? c.key}
                    </span>
                  ) : (
                    <button
                      data-rac-button=""
                      type="button"
                      className={activeSort ? "auto-sort-active" : undefined}
                      aria-label={tr("Sort {0}", [c.label ?? c.key])}
                      disabled={sortMode === "none"}
                      onClick={(e) => {
                        if (sortMode === "none") return;
                        const old = sort.find((s) => s.id === c.key);
                        const next = old
                          ? old.desc
                            ? undefined
                            : {
                                ...old,
                                desc: true,
                              }
                          : {
                              id: c.key,
                              desc: false,
                            };
                        onSort([
                          ...(e.shiftKey && sortMode === "multi"
                            ? sort.filter((s) => s.id !== c.key)
                            : []),
                          ...(next ? [next] : []),
                        ]);
                      }}
                    >
                      {c.label ?? c.key}
                      {activeSort && (
                        <span
                          className="auto-sort-indicator"
                          aria-hidden="true"
                        >
                          {activeSort.desc ? "↓" : "↑"}
                        </span>
                      )}
                    </button>
                  ))}
                {c.tip != null && c.tip !== false && c.tip !== "" && (
                  <AutoTip
                    content={c.tip}
                    tipComponent={c.tipComponent ?? tipComponent}
                  >
                    <button
                      data-rac-button=""
                      type="button"
                      className="auto-tip-trigger"
                      aria-label={c.label ?? c.key}
                    >
                      <span aria-hidden="true">ⓘ</span>
                    </button>
                  </AutoTip>
                )}
                {c.filterable && (canHeaderFilter || isFiltered) && (
                  <Popover
                    content={
                      <ColumnFilter
                        column={c}
                        rows={rows}
                        query={filter}
                        filterRules={filterRules}
                        onChange={onFilter}
                      />
                    }
                  >
                    <button
                      data-rac-button=""
                      type="button"
                      className={isFiltered ? "auto-filter-active" : undefined}
                      aria-label={tr("Filter {0}", [c.label ?? c.key])}
                    >
                      ⌄
                    </button>
                  </Popover>
                )}
                {resizable && (
                  <span
                    className="auto-resize"
                    role="separator"
                    tabIndex={0}
                    aria-orientation="vertical"
                    aria-label={tr("Resize column {0}", [c.label ?? c.key])}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                        e.preventDefault();
                        onResize(
                          c.key,
                          Math.max(
                            c.minWidth ?? 60,
                            Number(style(c).width) +
                              (e.key === "ArrowRight" ? 10 : -10),
                          ),
                        );
                      }
                    }}
                    onPointerDown={(e) => {
                      e.preventDefault();
                      const start = e.clientX,
                        base = Number(style(c).width),
                        el = e.currentTarget;
                      el.setPointerCapture(e.pointerId);
                      let size = base;
                      const move = (ev: PointerEvent) => {
                        size = Math.max(
                          c.minWidth ?? 60,
                          base + ev.clientX - start,
                        );
                        el.style.transform = `translateX(${size - base}px)`;
                      };
                      const end = () => {
                        el.style.transform = "";
                        onResize(c.key, size);
                        el.removeEventListener("pointermove", move);
                        el.removeEventListener("pointerup", end);
                        el.removeEventListener("pointercancel", end);
                      };
                      el.addEventListener("pointermove", move);
                      el.addEventListener("pointerup", end);
                      el.addEventListener("pointercancel", end);
                    }}
                  />
                )}
              </div>
            </th>
          );
        })}
        {hasActions && (
          <th
            style={{
              width: actionWidth ?? 140,
            }}
          >
            {tr("Actions")}
          </th>
        )}
      </tr>
    </thead>
  );
}
