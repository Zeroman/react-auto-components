import type { CSSProperties, ReactNode } from "react";
import type { ComponentDensity, ComponentSize, Option } from "../../core/types";

export type AutoSelectValue = Option["value"];

export type AutoSelectType = "select" | "checkbox" | "radio" | "segment";

/**
 * Option item for `AutoSelect`.
 * Compatible with `[ { label: 'xx', value: 'xx', group: 'yy' } ]`.
 */
export interface AutoSelectOption<V extends AutoSelectValue = AutoSelectValue> {
  label: string;
  value: V;
  group?: string;
  disabled?: boolean;
  /** Optional description or metadata displayed or used by custom renderers. */
  description?: string;
}

export interface AutoSelectLoadParams {
  search: string;
  /** Zero-based page index. */
  page: number;
  pageSize: number;
  /** Zero-based item offset (`page * pageSize`). */
  offset: number;
  signal: AbortSignal;
}

export interface AutoSelectLoadResult<
  V extends AutoSelectValue = AutoSelectValue,
> {
  options: readonly AutoSelectOption<V>[];
  /** Whether more pages are available. When omitted, inferred from `total` or `options.length >= pageSize`. */
  hasMore?: boolean;
  /** Total matching items across all pages, when known. */
  total?: number;
}

export type AutoSelectLoader<V extends AutoSelectValue = AutoSelectValue> = (
  params: AutoSelectLoadParams,
) => Promise<AutoSelectLoadResult<V>>;

export interface AutoSelectClassNames {
  root?: string;
  trigger?: string;
  menu?: string;
  search?: string;
  listbox?: string;
  group?: string;
  option?: string;
  tag?: string;
  status?: string;
}

export interface AutoSelectStyles {
  root?: CSSProperties;
  trigger?: CSSProperties;
  menu?: CSSProperties;
  search?: CSSProperties;
  listbox?: CSSProperties;
  group?: CSSProperties;
  option?: CSSProperties;
  tag?: CSSProperties;
  status?: CSSProperties;
}

export interface AutoSelectHandle {
  focus: () => void;
  open: () => void;
  close: () => void;
  clear: () => void;
  reload: () => void;
}

export interface AutoSelectBaseProps<
  V extends AutoSelectValue = AutoSelectValue,
> {
  id?: string;
  name?: string;
  /** Display and selection mode. Default `"select"` (dropdown combobox). `"checkbox"`, `"radio"`, and `"segment"` render inline groups sharing the same options/loadOptions logic. */
  type?: AutoSelectType;
  /** Static or local options (supports massive datasets via virtualization). */
  options?: readonly AutoSelectOption<V>[];
  /** Async paginated loader for massive/remote datasets and infinite scroll. */
  loadOptions?: AutoSelectLoader<V>;
  /** Page size passed to `loadOptions`. Default `50`. */
  pageSize?: number;
  /** Debounce delay in ms for remote search (`loadOptions`). Default `250`. */
  searchDebounceMs?: number;
  /** Pre-resolved option objects for selected values not yet present in loaded pages. */
  selectedOptions?: readonly AutoSelectOption<V>[];
  /** Load initial page immediately on mount instead of waiting for first open. */
  loadOnMount?: boolean;
  /** Enable virtualized list rendering. Default `true`. */
  virtual?: boolean;
  /** Estimated height in px for each option row. Default `36`. */
  optionHeight?: number;
  /** Estimated height in px for each group header row. Default `28`. */
  groupHeight?: number;
  /** Extra rows rendered outside the visible viewport. Default `6`. */
  overscan?: number;
  /** Maximum height in px of the scrollable listbox. Default `260`. */
  maxHeight?: number;
  /** Show search input inside the dropdown. Default `true`. */
  searchable?: boolean;
  /** Custom local filter predicate. */
  filterOption?: (option: AutoSelectOption<V>, search: string) => boolean;
  /** Allow clearing the current selection. Default `true`. */
  clearable?: boolean;
  disabled?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  loadingText?: string;
  /** Maximum selected tags shown in multiple mode before collapsing into `+N`. */
  maxTagCount?: number;
  /** Custom option label renderer. */
  renderOption?: (
    option: AutoSelectOption<V>,
    state: { selected: boolean; active: boolean },
  ) => ReactNode;
  /** Custom group header renderer. */
  renderGroup?: (group: string, count: number) => ReactNode;
  /** Custom label resolver when an option object is not loaded. */
  resolveLabel?: (value: V) => string;
  size?: ComponentSize;
  density?: ComponentDensity;
  className?: string;
  style?: CSSProperties;
  classNames?: AutoSelectClassNames;
  styles?: AutoSelectStyles;
  "aria-label"?: string;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "data-testid"?: string;
  onOpenChange?: (open: boolean) => void;
  onSearchChange?: (search: string) => void;
}

export interface AutoSelectSingleProps<
  V extends AutoSelectValue = AutoSelectValue,
> extends AutoSelectBaseProps<V> {
  type?: "select" | "radio" | "segment";
  multiple?: false;
  value?: V | null;
  defaultValue?: V | null;
  onChange?: (
    value: V | undefined,
    option: AutoSelectOption<V> | undefined,
  ) => void;
}

export interface AutoSelectMultipleProps<
  V extends AutoSelectValue = AutoSelectValue,
> extends AutoSelectBaseProps<V> {
  type?: "select" | "checkbox" | "segment";
  multiple: true;
  value?: readonly V[];
  defaultValue?: readonly V[];
  onChange?: (value: V[], options: AutoSelectOption<V>[]) => void;
}

export interface AutoSelectCheckboxProps<
  V extends AutoSelectValue = AutoSelectValue,
> extends AutoSelectBaseProps<V> {
  type: "checkbox";
  multiple?: boolean;
  value?: readonly V[];
  defaultValue?: readonly V[];
  onChange?: (value: V[], options: AutoSelectOption<V>[]) => void;
}

export type AutoSelectProps<V extends AutoSelectValue = AutoSelectValue> =
  | AutoSelectSingleProps<V>
  | AutoSelectMultipleProps<V>
  | AutoSelectCheckboxProps<V>;

export type FlatSelectItem<V extends AutoSelectValue = AutoSelectValue> =
  | {
      kind: "group";
      key: string;
      group: string;
      count: number;
    }
  | {
      kind: "option";
      key: string;
      option: AutoSelectOption<V>;
      optionIndex: number;
    };
