import { useState, type ReactNode } from "react";
import { useAutoText } from "../../core/i18n";
import { devWarn } from "../../core/errors";
import { isQueryNode, type QueryNode } from "../../core/query";
import { AutoSelect } from "../AutoSelect";
import { FilterEditor } from "./FilterEditor";
import {
  filterableColumns,
  sortCapability,
  type FilterRuleOptions,
} from "./filterRules";
import { localId } from "./localId";
import {
  active,
  replaceActive,
  type Presets,
  type TableSettings,
} from "./settings";
import type { AutoColumn, TableSort } from "./types";

function SmallIcon({ children }: { children: ReactNode }) {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const GripIcon = () => (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <circle cx="9" cy="6" r="1.5" />
    <circle cx="15" cy="6" r="1.5" />
    <circle cx="9" cy="12" r="1.5" />
    <circle cx="15" cy="12" r="1.5" />
    <circle cx="9" cy="18" r="1.5" />
    <circle cx="15" cy="18" r="1.5" />
  </svg>
);

const tabIcons: Record<keyof TableSettings, ReactNode> = {
  layout: (
    <SmallIcon>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M9 3v18" />
      <path d="M15 3v18" />
    </SmallIcon>
  ),
  sort: (
    <SmallIcon>
      <path d="m3 8 4-4 4 4" />
      <path d="M7 4v16" />
      <path d="m21 16-4 4-4-4" />
      <path d="M17 20V4" />
    </SmallIcon>
  ),
  filter: (
    <SmallIcon>
      <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
    </SmallIcon>
  ),
  export: (
    <SmallIcon>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </SmallIcon>
  ),
};

const ChevronUpIcon = () => (
  <SmallIcon>
    <path d="m18 15-6-6-6 6" />
  </SmallIcon>
);

const ChevronDownIcon = () => (
  <SmallIcon>
    <path d="m6 9 6 6 6-6" />
  </SmallIcon>
);

const PinLeftIcon = () => (
  <SmallIcon>
    <line x1="4" y1="5" x2="4" y2="19" />
    <path d="M11 8 7 12l4 4" />
    <path d="M7 12h13" />
  </SmallIcon>
);

const PinRightIcon = () => (
  <SmallIcon>
    <line x1="20" y1="5" x2="20" y2="19" />
    <path d="m13 8 4 4-4 4" />
    <path d="M17 12H4" />
  </SmallIcon>
);

function countFilterConditions(node: QueryNode): number {
  if (node.kind === "condition") return 1;
  return node.children.reduce(
    (sum, child) => sum + countFilterConditions(child),
    0,
  );
}

export function SettingsPanel<T extends object>({
  value,
  columns,
  onChange,
  tab: controlledTab,
  onTabChange,
  filterRules,
}: {
  value: TableSettings;
  columns: readonly AutoColumn<T>[];
  onChange: (v: TableSettings) => void;
  tab?: keyof TableSettings;
  onTabChange?: (tab: keyof TableSettings) => void;
  filterRules?: FilterRuleOptions;
}) {
  const tr = useAutoText();
  const [internalTab, setInternalTab] = useState<keyof TableSettings>("layout");
  const tab = controlledTab ?? internalTab;
  const setTab = (next: keyof TableSettings) => {
    setInternalTab(next);
    onTabChange?.(next);
  };
  const [name, setName] = useState("");
  const [raw, setRaw] = useState("");
  const [error, setError] = useState("");
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [overKey, setOverKey] = useState<string | null>(null);
  const [presetOpen, setPresetOpen] = useState(false);

  const group = value[tab] as Presets<unknown>;
  function changeGroup(g: Presets<unknown>) {
    onChange({
      ...value,
      [tab]: g,
    });
  }

  const layout = active(value.layout);
  const sort = active(value.sort);
  const filter = active(value.filter);
  const exp = active(value.export);

  const setLayout = (next: typeof layout) =>
    onChange({
      ...value,
      layout: replaceActive(value.layout, next),
    });
  const setSort = (next: TableSort[]) =>
    onChange({
      ...value,
      sort: replaceActive(value.sort, next),
    });

  const exportableColumns = columns.filter((c) => c.export !== false);
  const visibleCount = layout.order.filter(
    (k) => columns.some((c) => c.key === k) && !layout.hidden.includes(k),
  ).length;
  const totalCount = layout.order.filter((k) =>
    columns.some((c) => c.key === k),
  ).length;
  const filterCount = countFilterConditions(filter);
  const selectedExportCount = exportableColumns.filter((c) =>
    exp.columns.includes(c.key),
  ).length;
  const sortMode = sortCapability(filterRules);
  const sortableColumns = columns.filter((c) => c.sortable !== false);
  const canAddSort =
    sortMode === "none"
      ? false
      : sortMode === "single"
        ? sort.length < 1 && sortableColumns.length > 0
        : sort.length < sortableColumns.length;

  const tabs: {
    key: keyof TableSettings;
    label: string;
    badge?: string;
  }[] = [
    {
      key: "layout",
      label: tr("Columns"),
      badge: `${visibleCount}/${totalCount}`,
    },
    {
      key: "sort",
      label: tr("Sort"),
      badge: sort.length ? String(sort.length) : undefined,
    },
    {
      key: "filter",
      label: tr("Filter"),
      badge: filterCount ? String(filterCount) : undefined,
    },
    {
      key: "export",
      label: tr("Export"),
      badge: `${selectedExportCount}/${exportableColumns.length}`,
    },
  ];

  return (
    <div className="auto-settings">
      <div
        className="auto-settings-tabs"
        role="group"
        aria-label={tr("Table settings")}
      >
        {tabs.map((item) => (
          <button
            data-rac-button=""
            key={item.key}
            type="button"
            className="auto-settings-tab"
            aria-pressed={tab === item.key}
            onClick={() => {
              setTab(item.key);
              setRaw("");
              setError("");
            }}
          >
            {tabIcons[item.key]}
            <span className="auto-settings-tab-label">{item.label}</span>
            {item.badge && (
              <span className="auto-settings-tab-badge" aria-hidden="true">
                {item.badge}
              </span>
            )}
          </button>
        ))}
      </div>

      <div
        className="auto-preset"
        data-expanded={presetOpen ? "true" : undefined}
      >
        <div className="auto-preset-bar">
          <div className="auto-preset-select">
            <span className="auto-preset-label">{tr("Active preset")}</span>
            <select
              aria-label={tr("Active preset")}
              value={group.activeId}
              onChange={(e) =>
                changeGroup({
                  ...group,
                  activeId: e.target.value,
                })
              }
            >
              {group.presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.id === "default" ? tr("Default preset") : p.name}
                </option>
              ))}
            </select>
            <span className="auto-preset-scope">{tr("Current tab only")}</span>
          </div>
          <button
            data-rac-button=""
            type="button"
            className="auto-settings-link-btn auto-preset-toggle"
            aria-expanded={presetOpen}
            onClick={() => setPresetOpen((open) => !open)}
          >
            {presetOpen ? tr("Done") : tr("Manage presets")}
          </button>
        </div>
        {presetOpen && (
          <div className="auto-preset-actions">
            <input
              aria-label={tr("Preset name")}
              placeholder={tr("Preset name")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button
              data-rac-button=""
              type="button"
              disabled={!name.trim()}
              onClick={() => {
                const id = localId();
                changeGroup({
                  ...group,
                  activeId: id,
                  presets: [
                    ...group.presets,
                    {
                      id,
                      name: name.trim(),
                      value: structuredClone(active(group)),
                    },
                  ],
                });
                setName("");
              }}
            >
              {tr("Save as new preset")}
            </button>
            <button
              data-rac-button=""
              type="button"
              disabled={!name.trim()}
              onClick={() => {
                changeGroup({
                  ...group,
                  presets: group.presets.map((p) =>
                    p.id === group.activeId
                      ? {
                          ...p,
                          name: name.trim(),
                        }
                      : p,
                  ),
                });
                setName("");
              }}
            >
              {tr("Rename")}
            </button>
            <button
              data-rac-button=""
              type="button"
              className="auto-settings-danger-btn"
              disabled={group.presets.length === 1}
              onClick={() => {
                const presets = group.presets.filter(
                  (p) => p.id !== group.activeId,
                );
                changeGroup({
                  ...group,
                  presets,
                  activeId: presets[0].id,
                });
              }}
            >
              {tr("Delete preset")}
            </button>
          </div>
        )}
      </div>

      <div className="auto-settings-body">
        {tab === "layout" && (
          <div className="auto-settings-section">
            <div className="auto-settings-section-bar">
              <div className="auto-settings-inline-field">
                <AutoSelect<typeof layout.density>
                  type="segment"
                  size="small"
                  searchable={false}
                  clearable={false}
                  aria-label={tr("Density")}
                  value={layout.density}
                  options={[
                    { value: "inherit", label: tr("Default") },
                    { value: "compact", label: tr("Compact") },
                    { value: "normal", label: tr("Normal") },
                    { value: "comfortable", label: tr("Comfortable") },
                  ]}
                  onChange={(next) => {
                    if (next)
                      setLayout({
                        ...layout,
                        density: next,
                      });
                  }}
                />
              </div>
              <div className="auto-settings-meta-actions">
                <span className="auto-settings-count">
                  {tr("{0} / {1} visible", [visibleCount, totalCount])}
                </span>
                <button
                  data-rac-button=""
                  type="button"
                  className="auto-settings-link-btn"
                  disabled={visibleCount === totalCount}
                  onClick={() => setLayout({ ...layout, hidden: [] })}
                >
                  {tr("Show all")}
                </button>
              </div>
            </div>

            <div className="auto-settings-list">
              <div className="auto-settings-list-head" aria-hidden="true">
                <span>{tr("Column")}</span>
                <span>{tr("Width")}</span>
                <span>{tr("Pin")}</span>
                <span>{tr("Reorder")}</span>
              </div>
              {layout.order.map((key, index) => {
                const c = columns.find((col) => col.key === key);
                if (!c) return null;
                const hidden = layout.hidden.includes(key);
                const pinned = layout.pin[key] ?? "";
                const label = c.label ?? key;
                const move = (to: number) => {
                  const order = [...layout.order];
                  order.splice(index, 1);
                  order.splice(to, 0, key);
                  setLayout({
                    ...layout,
                    order,
                  });
                };
                return (
                  <div
                    className="auto-setting-row auto-setting-col-row"
                    key={key}
                    data-hidden={hidden ? "true" : undefined}
                    data-dragging={dragKey === key ? "true" : undefined}
                    data-drag-over={
                      overKey === key && dragKey !== key ? "true" : undefined
                    }
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData("text/plain", key);
                      setDragKey(key);
                    }}
                    onDragEnd={() => {
                      setDragKey(null);
                      setOverKey(null);
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (overKey !== key) setOverKey(key);
                    }}
                    onDragLeave={() => {
                      if (overKey === key) setOverKey(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const fromKey = e.dataTransfer.getData("text/plain");
                      const from = layout.order.indexOf(fromKey);
                      setDragKey(null);
                      setOverKey(null);
                      if (from < 0 || from === index) return;
                      const order = [...layout.order];
                      const [item] = order.splice(from, 1);
                      order.splice(index, 0, item);
                      setLayout({
                        ...layout,
                        order,
                      });
                    }}
                  >
                    <div className="auto-setting-col-main">
                      <span className="auto-setting-grip" aria-hidden="true">
                        <GripIcon />
                      </span>
                      <label className="auto-setting-check">
                        <input
                          type="checkbox"
                          checked={!hidden}
                          onChange={(e) =>
                            setLayout({
                              ...layout,
                              hidden: e.target.checked
                                ? layout.hidden.filter((k) => k !== key)
                                : [...layout.hidden, key],
                            })
                          }
                        />
                        <span className="auto-setting-col-label">{label}</span>
                      </label>
                    </div>
                    <div className="auto-setting-width">
                      <input
                        aria-label={tr("Column width {0}", [label])}
                        type="number"
                        min={40}
                        value={layout.widths[key] ?? c.width ?? 150}
                        onChange={(e) =>
                          setLayout({
                            ...layout,
                            widths: {
                              ...layout.widths,
                              [key]: Math.max(40, Number(e.target.value)),
                            },
                          })
                        }
                      />
                      <span className="auto-setting-unit" aria-hidden="true">
                        px
                      </span>
                    </div>
                    <div
                      className="auto-setting-pin-group"
                      role="group"
                      aria-label={tr("Pin {0}", [label])}
                    >
                      <button
                        data-rac-button=""
                        type="button"
                        className="auto-setting-icon-btn auto-setting-pin-btn"
                        aria-label={tr("Pin {0} left", [label])}
                        aria-pressed={pinned === "left"}
                        title={tr("Pin left")}
                        onClick={() =>
                          setLayout({
                            ...layout,
                            pin: {
                              ...layout.pin,
                              [key]: pinned === "left" ? null : "left",
                            },
                          })
                        }
                      >
                        <PinLeftIcon />
                      </button>
                      <button
                        data-rac-button=""
                        type="button"
                        className="auto-setting-icon-btn auto-setting-pin-btn"
                        aria-label={tr("Pin {0} right", [label])}
                        aria-pressed={pinned === "right"}
                        title={tr("Pin right")}
                        onClick={() =>
                          setLayout({
                            ...layout,
                            pin: {
                              ...layout.pin,
                              [key]: pinned === "right" ? null : "right",
                            },
                          })
                        }
                      >
                        <PinRightIcon />
                      </button>
                    </div>
                    <div className="auto-setting-order">
                      <button
                        data-rac-button=""
                        type="button"
                        className="auto-setting-icon-btn"
                        aria-label={tr("Move {0} up", [label])}
                        disabled={!index}
                        onClick={() => move(index - 1)}
                      >
                        <ChevronUpIcon />
                      </button>
                      <button
                        data-rac-button=""
                        type="button"
                        className="auto-setting-icon-btn"
                        aria-label={tr("Move {0} down", [label])}
                        disabled={index === layout.order.length - 1}
                        onClick={() => move(index + 1)}
                      >
                        <ChevronDownIcon />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === "sort" && (
          <div className="auto-settings-card">
            <div className="auto-settings-card-head">
              <span className="auto-settings-card-title">
                {tr("Sort rules")}
              </span>
              <button
                data-rac-button=""
                type="button"
                disabled={!canAddSort}
                onClick={() => {
                  if (!canAddSort) return;
                  const c = sortableColumns.find(
                    (col) => !sort.some((s) => s.id === col.key),
                  );
                  if (c)
                    setSort([
                      ...sort,
                      {
                        id: c.key,
                        desc: false,
                      },
                    ]);
                }}
              >
                {tr("Add sort")}
              </button>
            </div>
            {sort.length === 0 ? (
              <p className="auto-settings-empty">
                {sortMode === "none"
                  ? tr("Sorting is disabled for the current data source.")
                  : tr(
                      "No sort rules yet. Add a column to set a default sort order.",
                    )}
              </p>
            ) : (
              <div className="auto-settings-rules">
                {sort.map((s, i) => (
                  <div
                    key={i}
                    className="auto-setting-row auto-setting-sort-row"
                  >
                    <span className="auto-setting-index" aria-hidden="true">
                      {i + 1}
                    </span>
                    <select
                      aria-label={tr("Sort field {0}", [i + 1])}
                      value={s.id}
                      onChange={(e) =>
                        setSort(
                          sort.map((x, j) =>
                            j === i
                              ? {
                                  ...x,
                                  id: e.target.value,
                                }
                              : x,
                          ),
                        )
                      }
                    >
                      {!sortableColumns.some((c) => c.key === s.id) && (
                        <option value={s.id}>
                          {columns.find((c) => c.key === s.id)?.label ?? s.id}
                        </option>
                      )}
                      {sortableColumns.map((c) => (
                        <option key={c.key} value={c.key}>
                          {c.label ?? c.key}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label={tr("Sort direction {0}", [i + 1])}
                      value={String(s.desc)}
                      onChange={(e) =>
                        setSort(
                          sort.map((x, j) =>
                            j === i
                              ? {
                                  ...x,
                                  desc: e.target.value === "true",
                                }
                              : x,
                          ),
                        )
                      }
                    >
                      <option value="false">{tr("Ascending")}</option>
                      <option value="true">{tr("Descending")}</option>
                    </select>
                    <button
                      data-rac-button=""
                      type="button"
                      className="auto-settings-danger-btn"
                      onClick={() => setSort(sort.filter((_, j) => j !== i))}
                    >
                      {tr("Remove")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "filter" && (
          <div className="auto-settings-section">
            <div className="auto-settings-card">
              <FilterEditor
                columns={columns}
                value={filter}
                filterRules={filterRules}
                onChange={(q) => {
                  setRaw("");
                  onChange({
                    ...value,
                    filter: replaceActive(value.filter, q),
                  });
                }}
              />
            </div>
            <details className="auto-settings-advanced" open={!!error}>
              <summary>
                <span>{tr("Advanced filter (JSON)")}</span>
                <span className="auto-settings-json-tag">JSON</span>
              </summary>
              <div className="auto-settings-advanced-body">
                <textarea
                  aria-label={tr("Filter JSON")}
                  rows={6}
                  value={raw || JSON.stringify(filter, null, 2)}
                  onChange={(e) => setRaw(e.target.value)}
                />
                <div className="auto-settings-advanced-actions">
                  {error ? (
                    <p className="auto-settings-error" role="alert">
                      {error}
                    </p>
                  ) : (
                    <span />
                  )}
                  <button
                    data-rac-button=""
                    type="button"
                    onClick={() => {
                      try {
                        const q = JSON.parse(
                          raw || JSON.stringify(filter),
                        ) as QueryNode;
                        if (
                          !isQueryNode(
                            q,
                            filterableColumns(columns).map((c) => c.key),
                          )
                        ) {
                          devWarn(
                            "AutoTable",
                            "RAC-TABLE-FILTER",
                            "The filter JSON is not a query this table can apply.",
                            'Use { kind: "group", operator: "and" | "or", children } or { kind: "condition", field, operator, value }. field must be a filterable column key. Use a supported MatchOperator. between value is [from, to].',
                          );
                          setError(tr("Invalid filter"));
                          return;
                        }
                        onChange({
                          ...value,
                          filter: replaceActive(value.filter, q),
                        });
                        setError("");
                      } catch (e) {
                        devWarn(
                          "AutoTable",
                          "RAC-TABLE-FILTER",
                          `Filter JSON failed to parse: ${e instanceof Error ? e.message : String(e)}.`,
                          'Paste a JSON query. Groups use kind "group"; conditions use kind "condition". The screen keeps the previous filter.',
                        );
                        setError(tr("Invalid filter"));
                      }
                    }}
                  >
                    {tr("Apply filter")}
                  </button>
                </div>
              </div>
            </details>
          </div>
        )}

        {tab === "export" && (
          <div className="auto-settings-section">
            <div className="auto-settings-card">
              <div className="auto-settings-export-fields">
                <label className="auto-settings-field">
                  <span>{tr("Export file name")}</span>
                  <input
                    aria-label={tr("Export file name")}
                    value={exp.fileName}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        export: replaceActive(value.export, {
                          ...exp,
                          fileName: e.target.value,
                        }),
                      })
                    }
                  />
                </label>
                <label className="auto-settings-field">
                  <span>{tr("Export format")}</span>
                  <select
                    aria-label={tr("Export format")}
                    value={exp.format}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        export: replaceActive(value.export, {
                          ...exp,
                          format: e.target.value as typeof exp.format,
                        }),
                      })
                    }
                  >
                    {["csv", "json", "xlsx"].map((f) => (
                      <option key={f} value={f}>
                        {f.toUpperCase()}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="auto-settings-field">
                  <span>{tr("Export scope")}</span>
                  <select
                    aria-label={tr("Export scope")}
                    value={exp.scope}
                    onChange={(e) =>
                      onChange({
                        ...value,
                        export: replaceActive(value.export, {
                          ...exp,
                          scope: e.target.value as typeof exp.scope,
                        }),
                      })
                    }
                  >
                    <option value="filtered">{tr("Filtered rows")}</option>
                    <option value="page">{tr("Current page")}</option>
                    <option value="selected">{tr("Selected rows")}</option>
                  </select>
                </label>
              </div>
            </div>

            <div className="auto-settings-card">
              <div className="auto-settings-card-head">
                <span className="auto-settings-card-title">
                  {tr("Export columns")}{" "}
                  <span className="auto-settings-count">
                    {selectedExportCount}/{exportableColumns.length}
                  </span>
                </span>
                <div className="auto-settings-meta-actions">
                  <button
                    data-rac-button=""
                    type="button"
                    className="auto-settings-link-btn"
                    disabled={selectedExportCount === exportableColumns.length}
                    onClick={() =>
                      onChange({
                        ...value,
                        export: replaceActive(value.export, {
                          ...exp,
                          columns: exportableColumns.map((c) => c.key),
                        }),
                      })
                    }
                  >
                    {tr("Select all")}
                  </button>
                  <button
                    data-rac-button=""
                    type="button"
                    className="auto-settings-link-btn"
                    disabled={selectedExportCount === 0}
                    onClick={() =>
                      onChange({
                        ...value,
                        export: replaceActive(value.export, {
                          ...exp,
                          columns: [],
                        }),
                      })
                    }
                  >
                    {tr("Clear")}
                  </button>
                </div>
              </div>
              <div className="auto-settings-export-grid">
                {exportableColumns.map((c) => {
                  const checked = exp.columns.includes(c.key);
                  return (
                    <label
                      className="auto-settings-export-item"
                      data-checked={checked ? "true" : undefined}
                      key={c.key}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          onChange({
                            ...value,
                            export: replaceActive(value.export, {
                              ...exp,
                              columns: e.target.checked
                                ? [...exp.columns, c.key]
                                : exp.columns.filter((k) => k !== c.key),
                            }),
                          })
                        }
                      />
                      <span>{c.label ?? c.key}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
