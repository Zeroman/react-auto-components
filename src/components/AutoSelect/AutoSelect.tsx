import {
  autoUpdate,
  flip,
  FloatingFocusManager,
  FloatingPortal,
  offset,
  shift,
  size as floatingSize,
  useDismiss,
  useFloating,
  useInteractions,
  useMergeRefs,
  useRole,
} from "@floating-ui/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ForwardedRef,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { useAutoText } from "../../core/i18n";
import { buildFlatSelectItems, mergeUniqueOptions } from "./grouping";
import type {
  AutoSelectHandle,
  AutoSelectOption,
  AutoSelectProps,
  AutoSelectValue,
  FlatSelectItem,
} from "./types";

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

function findNextEnabledIndex<V extends AutoSelectValue>(
  items: readonly FlatSelectItem<V>[],
  fromIndex: number,
  direction: 1 | -1,
): number {
  if (items.length === 0) return -1;
  let idx = fromIndex;
  for (let step = 0; step < items.length; step++) {
    idx = (idx + direction + items.length) % items.length;
    const item = items[idx];
    if (item && item.kind === "option" && !item.option.disabled) {
      return idx;
    }
  }
  return -1;
}

function findEdgeEnabledIndex<V extends AutoSelectValue>(
  items: readonly FlatSelectItem<V>[],
  edge: "first" | "last",
): number {
  if (edge === "first") {
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "option" && !item.option.disabled) return i;
    }
  } else {
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (item.kind === "option" && !item.option.disabled) return i;
    }
  }
  return -1;
}

function AutoSelectInner<V extends AutoSelectValue = AutoSelectValue>(
  props: AutoSelectProps<V>,
  ref: ForwardedRef<AutoSelectHandle>,
) {
  const {
    id,
    name,
    options,
    loadOptions,
    pageSize = 50,
    searchDebounceMs,
    selectedOptions,
    loadOnMount = false,
    virtual = true,
    optionHeight = 36,
    groupHeight = 28,
    overscan = 6,
    maxHeight = 260,
    searchable = true,
    filterOption,
    clearable = true,
    disabled = false,
    placeholder,
    searchPlaceholder,
    emptyText,
    loadingText,
    maxTagCount,
    renderOption,
    renderGroup,
    resolveLabel,
    size,
    density,
    className,
    style,
    classNames,
    styles,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledBy,
    "aria-describedby": ariaDescribedBy,
    "aria-invalid": ariaInvalid,
    "data-testid": dataTestId,
    onOpenChange,
    onSearchChange,
  } = props;

  const services = useAutoConfig();
  const tr = useAutoText();
  const generatedId = useId();
  const controlId = id ?? `rac-select-${generatedId}`;
  const listboxId = `${controlId}-listbox`;

  const resolvedSize = size ?? services.size ?? "medium";
  const resolvedDensity = density ?? services.density ?? "comfortable";
  const effectiveDebounce =
    searchDebounceMs ?? (loadOptions ? 250 : 0);

  const [open, setOpenState] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  // Uncontrolled state for single and multiple modes
  const [localSingle, setLocalSingle] = useState<V | undefined>(() =>
    !props.multiple && props.defaultValue !== undefined && props.defaultValue !== null
      ? props.defaultValue
      : undefined,
  );
  const [localMulti, setLocalMulti] = useState<V[]>(() =>
    props.multiple && props.defaultValue ? [...props.defaultValue] : [],
  );

  // Remote loading state
  const [remoteOptions, setRemoteOptions] = useState<AutoSelectOption<V>[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorScope, setLoadErrorScope] = useState<"initial" | "more" | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(-1);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [reloadEpoch, setReloadEpoch] = useState(0);

  // Cache selected options so labels stay visible across remote searches/pages
  const [pinnedOptions, setPinnedOptions] = useState<AutoSelectOption<V>[]>([]);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const listboxRef = useRef<HTMLDivElement>(null);
  const loadAbortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  const setOpen = useCallback(
    (next: boolean) => {
      if (disabled && next) return;
      setOpenState(next);
      onOpenChange?.(next);
      if (!next) {
        setActiveIndex(-1);
      }
    },
    [disabled, onOpenChange],
  );

  // Debounce search for remote loading
  useEffect(() => {
    if (effectiveDebounce <= 0) {
      setDebouncedSearch(search);
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, effectiveDebounce);
    return () => clearTimeout(timer);
  }, [search, effectiveDebounce]);

  // Initial / search-triggered remote load
  useEffect(() => {
    if (!loadOptions) return;
    if (!open && !loadOnMount) return;

    loadAbortRef.current?.abort();
    loadMoreAbortRef.current?.abort();

    const controller = new AbortController();
    loadAbortRef.current = controller;

    setLoading(true);
    setLoadingMore(false);
    setLoadError(null);
    setLoadErrorScope(null);

    loadOptions({
      search: debouncedSearch,
      page: 0,
      pageSize,
      offset: 0,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        const incoming = res.options ?? [];
        const inferredHasMore =
          res.hasMore !== undefined
            ? res.hasMore
            : res.total !== undefined
              ? incoming.length < res.total
              : incoming.length >= pageSize;
        setRemoteOptions([...incoming]);
        setPage(0);
        setHasMore(inferredHasMore);
        setHasLoadedOnce(true);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setLoadErrorScope("initial");
        setLoading(false);
        setHasLoadedOnce(true);
      });

    return () => {
      controller.abort();
    };
  }, [loadOptions, open, loadOnMount, debouncedSearch, pageSize, reloadEpoch]);

  const loadNextPage = useCallback(() => {
    if (!loadOptions || loading || loadingMore || !hasMore || loadError) return;
    const nextPage = page + 1;
    const controller = new AbortController();
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = controller;

    setLoadingMore(true);

    loadOptions({
      search: debouncedSearch,
      page: nextPage,
      pageSize,
      offset: nextPage * pageSize,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        const incoming = res.options ?? [];
        setRemoteOptions((prev) => {
          const merged = mergeUniqueOptions(prev, incoming);
          const nextHasMore =
            res.hasMore !== undefined
              ? res.hasMore
              : res.total !== undefined
                ? merged.length < res.total
                : incoming.length >= pageSize;
          setHasMore(nextHasMore);
          return merged;
        });
        setPage(nextPage);
        setLoadingMore(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setLoadErrorScope("more");
        setLoadingMore(false);
      });
  }, [
    loadOptions,
    loading,
    loadingMore,
    hasMore,
    loadError,
    page,
    debouncedSearch,
    pageSize,
  ]);

  // Combine static options (if any) and remote options
  const activeSourceOptions = useMemo(() => {
    if (loadOptions && options) {
      return mergeUniqueOptions(options, remoteOptions);
    }
    if (loadOptions) return remoteOptions;
    return options ?? [];
  }, [loadOptions, options, remoteOptions]);

  // Option lookup map for resolving selected labels
  const optionMap = useMemo(() => {
    const map = new Map<AutoSelectValue, AutoSelectOption<V>>();
    for (const opt of pinnedOptions) map.set(opt.value, opt);
    if (selectedOptions) {
      for (const opt of selectedOptions) map.set(opt.value, opt);
    }
    if (options) {
      for (const opt of options) map.set(opt.value, opt);
    }
    for (const opt of remoteOptions) map.set(opt.value, opt);
    return map;
  }, [pinnedOptions, selectedOptions, options, remoteOptions]);

  // Flat list of group headers + options.
  // When loadOptions is used without local options, server handles search filtering;
  // we still group by `option.group`. When local options are used, filter locally.
  const flatItems = useMemo(
    () =>
      buildFlatSelectItems(
        activeSourceOptions,
        loadOptions ? "" : search,
        filterOption,
      ),
    [activeSourceOptions, loadOptions, search, filterOption],
  );

  // Current selected values
  const singleValue: V | undefined = !props.multiple
    ? props.value !== undefined
      ? (props.value ?? undefined)
      : localSingle
    : undefined;

  const multiValues: readonly V[] = props.multiple
    ? props.value !== undefined
      ? props.value
      : localMulti
    : [];

  const isSelected = useCallback(
    (val: V): boolean => {
      if (props.multiple) {
        return multiValues.some((v) => Object.is(v, val));
      }
      return singleValue !== undefined && Object.is(singleValue, val);
    },
    [props.multiple, multiValues, singleValue],
  );

  const hasSelection = props.multiple
    ? multiValues.length > 0
    : singleValue !== undefined;

  const pinOption = useCallback((opt: AutoSelectOption<V>) => {
    setPinnedOptions((prev) => {
      if (prev.some((p) => Object.is(p.value, opt.value))) return prev;
      return [...prev, opt];
    });
  }, []);

  const commitSingle = useCallback(
    (nextVal: V | undefined, opt: AutoSelectOption<V> | undefined) => {
      if (props.multiple) return;
      if (opt) pinOption(opt);
      if (props.value === undefined) {
        setLocalSingle(nextVal);
      }
      props.onChange?.(nextVal, opt);
    },
    [props, pinOption],
  );

  const commitMulti = useCallback(
    (nextVals: V[], opts: AutoSelectOption<V>[]) => {
      if (!props.multiple) return;
      for (const o of opts) pinOption(o);
      if (props.value === undefined) {
        setLocalMulti(nextVals);
      }
      props.onChange?.(nextVals, opts);
    },
    [props, pinOption],
  );

  const handleSelectOption = useCallback(
    (opt: AutoSelectOption<V>) => {
      if (opt.disabled) return;
      if (props.multiple) {
        const exists = multiValues.some((v) => Object.is(v, opt.value));
        const nextVals = exists
          ? multiValues.filter((v) => !Object.is(v, opt.value))
          : [...multiValues, opt.value];
        const nextOpts = nextVals
          .map((v) => (Object.is(v, opt.value) ? opt : optionMap.get(v)))
          .filter((o): o is AutoSelectOption<V> => o !== undefined);
        commitMulti(nextVals, nextOpts);
      } else {
        commitSingle(opt.value, opt);
        setOpen(false);
        triggerRef.current?.focus();
      }
    },
    [props.multiple, multiValues, optionMap, commitMulti, commitSingle, setOpen],
  );

  const handleClear = useCallback(
    (e?: MouseEvent) => {
      e?.stopPropagation();
      if (disabled) return;
      if (props.multiple) {
        commitMulti([], []);
      } else {
        commitSingle(undefined, undefined);
      }
    },
    [disabled, props.multiple, commitMulti, commitSingle],
  );

  const handleRemoveTag = useCallback(
    (val: V, e: MouseEvent) => {
      e.stopPropagation();
      if (disabled || !props.multiple) return;
      const nextVals = multiValues.filter((v) => !Object.is(v, val));
      const nextOpts = nextVals
        .map((v) => optionMap.get(v))
        .filter((o): o is AutoSelectOption<V> => o !== undefined);
      commitMulti(nextVals, nextOpts);
    },
    [disabled, props.multiple, multiValues, optionMap, commitMulti],
  );

  // Floating positioning
  const { refs, floatingStyles, context } = useFloating({
    open,
    onOpenChange: setOpen,
    placement: "bottom-start",
    middleware: [
      offset(4),
      flip({ padding: 8 }),
      shift({ padding: 8 }),
      floatingSize({
        padding: 8,
        apply({ rects, availableHeight, elements }) {
          elements.floating.style.setProperty(
            "--auto-select-trigger-width",
            `${rects.reference.width}px`,
          );
          elements.floating.style.setProperty(
            "--auto-popover-available-height",
            `${Math.max(0, availableHeight)}px`,
          );
        },
      }),
    ],
    whileElementsMounted: autoUpdate,
  });

  const interactions = useInteractions([
    useDismiss(context),
    useRole(context, { role: "listbox" }),
  ]);

  const setReference = useCallback(
    (node: HTMLButtonElement | null) => {
      refs.setReference(node);
    },
    [refs],
  );
  const setFloating = useCallback(
    (node: HTMLDivElement | null) => {
      refs.setFloating(node);
    },
    [refs],
  );
  const mergedTriggerRef = useMergeRefs([triggerRef, setReference]);

  // Virtualizer
  const virtualizer = useVirtualizer({
    count: flatItems.length,
    getScrollElement: () => listboxRef.current,
    getItemKey: (index) => flatItems[index]?.key ?? index,
    estimateSize: (index) =>
      flatItems[index]?.kind === "group" ? groupHeight : optionHeight,
    overscan,
    enabled: virtual,
    initialRect: {
      height: maxHeight,
      width: 300,
    },
  });

  const virtualItems = virtual ? virtualizer.getVirtualItems() : [];

  // Trigger infinite scroll when near the end of virtualized items
  useEffect(() => {
    if (
      !open ||
      !virtual ||
      !loadOptions ||
      !hasMore ||
      loading ||
      loadingMore ||
      loadError
    ) {
      return;
    }
    if (virtualItems.length === 0) return;
    const last = virtualItems[virtualItems.length - 1];
    if (last && last.index >= flatItems.length - 3) {
      loadNextPage();
    }
  }, [
    open,
    virtual,
    loadOptions,
    hasMore,
    loading,
    loadingMore,
    loadError,
    virtualItems,
    flatItems.length,
    loadNextPage,
  ]);

  const handleListboxScroll = useCallback(() => {
    if (!loadOptions || !hasMore || loading || loadingMore || loadError) return;
    const el = listboxRef.current;
    if (!el) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight <= 48) {
      loadNextPage();
    }
  }, [loadOptions, hasMore, loading, loadingMore, loadError, loadNextPage]);

  // Focus search input when opening
  useEffect(() => {
    if (open && searchable) {
      const id = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [open, searchable]);

  // Imperative handle
  useImperativeHandle(
    ref,
    () => ({
      focus: () => triggerRef.current?.focus(),
      open: () => setOpen(true),
      close: () => setOpen(false),
      clear: () => handleClear(),
      reload: () => {
        setLoadError(null);
        setReloadEpoch((e) => e + 1);
      },
    }),
    [setOpen, handleClear],
  );

  // Keyboard navigation shared between trigger and search input
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (disabled) return;
      if (!open) {
        if (
          e.key === "ArrowDown" ||
          e.key === "ArrowUp" ||
          e.key === "Enter" ||
          e.key === " "
        ) {
          e.preventDefault();
          setOpen(true);
          const firstIdx = findEdgeEnabledIndex(flatItems, "first");
          setActiveIndex(firstIdx);
        }
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        triggerRef.current?.focus();
        return;
      }

      if (e.key === "ArrowDown") {
        e.preventDefault();
        const next = findNextEnabledIndex(
          flatItems,
          activeIndex < 0 ? -1 : activeIndex,
          1,
        );
        if (next >= 0) {
          setActiveIndex(next);
          if (virtual) virtualizer.scrollToIndex(next);
        }
        return;
      }

      if (e.key === "ArrowUp") {
        e.preventDefault();
        const prev = findNextEnabledIndex(
          flatItems,
          activeIndex < 0 ? 0 : activeIndex,
          -1,
        );
        if (prev >= 0) {
          setActiveIndex(prev);
          if (virtual) virtualizer.scrollToIndex(prev);
        }
        return;
      }

      if (e.key === "Home") {
        e.preventDefault();
        const first = findEdgeEnabledIndex(flatItems, "first");
        if (first >= 0) {
          setActiveIndex(first);
          if (virtual) virtualizer.scrollToIndex(first);
        }
        return;
      }

      if (e.key === "End") {
        e.preventDefault();
        const last = findEdgeEnabledIndex(flatItems, "last");
        if (last >= 0) {
          setActiveIndex(last);
          if (virtual) virtualizer.scrollToIndex(last);
        }
        return;
      }

      if (e.key === "Enter") {
        const activeItem = flatItems[activeIndex];
        if (activeItem && activeItem.kind === "option") {
          e.preventDefault();
          handleSelectOption(activeItem.option);
        }
      }
    },
    [
      disabled,
      open,
      setOpen,
      flatItems,
      activeIndex,
      virtual,
      virtualizer,
      handleSelectOption,
    ],
  );

  const getLabelForValue = (val: V): string => {
    const opt = optionMap.get(val);
    if (opt) return opt.label;
    if (resolveLabel) return resolveLabel(val);
    return String(val);
  };

  const activeItemId =
    open && activeIndex >= 0 && flatItems[activeIndex]?.kind === "option"
      ? `${controlId}-opt-${activeIndex}`
      : undefined;

  const renderFlatRow = (item: FlatSelectItem<V>, index: number) => {
    if (item.kind === "group") {
      return (
        <div
          key={item.key}
          role="presentation"
          data-group={item.group}
          className={cx("auto-select-group", classNames?.group)}
          style={styles?.group}
        >
          {renderGroup ? (
            renderGroup(item.group, item.count)
          ) : (
            <span>{item.group}</span>
          )}
        </div>
      );
    }

    const opt = item.option;
    const selected = isSelected(opt.value);
    const active = index === activeIndex;
    return (
      <button
        key={item.key}
        id={`${controlId}-opt-${index}`}
        type="button"
        role="option"
        aria-selected={selected}
        aria-disabled={opt.disabled || undefined}
        disabled={opt.disabled}
        data-active={active || undefined}
        data-selected={selected || undefined}
        className={cx(
          "auto-select-option",
          selected && "is-selected",
          active && "is-active",
          classNames?.option,
        )}
        style={styles?.option}
        onMouseEnter={() => {
          if (!opt.disabled) setActiveIndex(index);
        }}
        onClick={() => handleSelectOption(opt)}
      >
        {renderOption ? (
          renderOption(opt, { selected, active })
        ) : (
          <>
            <span className="auto-select-option-label">{opt.label}</span>
            {selected && (
              <span className="auto-select-option-check" aria-hidden="true">
                ✓
              </span>
            )}
          </>
        )}
      </button>
    );
  };

  // Render tags in multiple mode
  const visibleTags =
    props.multiple && maxTagCount !== undefined && maxTagCount >= 0
      ? multiValues.slice(0, maxTagCount)
      : multiValues;
  const hiddenTagCount =
    props.multiple && maxTagCount !== undefined && maxTagCount >= 0
      ? Math.max(0, multiValues.length - maxTagCount)
      : 0;

  return (
    <div
      className={cx("auto-root auto-select", className, classNames?.root)}
      style={{ ...style, ...styles?.root }}
      data-size={resolvedSize}
      data-density={resolvedDensity}
      data-open={open || undefined}
      data-disabled={disabled || undefined}
      data-testid={dataTestId ?? `rac-select-${controlId}`}
    >
      {name &&
        (props.multiple ? (
          multiValues.map((v, i) => (
            <input
              key={`${String(v)}-${i}`}
              type="hidden"
              name={name}
              value={String(v)}
            />
          ))
        ) : (
          <input
            type="hidden"
            name={name}
            value={singleValue !== undefined ? String(singleValue) : ""}
          />
        ))}

      <button
        id={controlId}
        ref={mergedTriggerRef}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-activedescendant={activeItemId}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={ariaInvalid}
        className={cx("auto-select-trigger", classNames?.trigger)}
        style={styles?.trigger}
        onClick={() => setOpen(!open)}
        onKeyDown={handleKeyDown}
      >
        <span className="auto-select-value">
          {!hasSelection ? (
            <span className="auto-select-placeholder">
              {placeholder ?? tr("Select")}
            </span>
          ) : props.multiple ? (
            <span className="auto-select-tags">
              {visibleTags.map((val, idx) => (
                <span
                  key={`${String(val)}-${idx}`}
                  className={cx("auto-select-tag", classNames?.tag)}
                  style={styles?.tag}
                >
                  <span className="auto-select-tag-label">
                    {getLabelForValue(val)}
                  </span>
                  {!disabled && (
                    <span
                      role="button"
                      tabIndex={-1}
                      aria-label={tr("Remove")}
                      className="auto-select-tag-remove"
                      onClick={(e) => handleRemoveTag(val, e)}
                    >
                      ×
                    </span>
                  )}
                </span>
              ))}
              {hiddenTagCount > 0 && (
                <span className="auto-select-tag auto-select-tag-more">
                  +{hiddenTagCount}
                </span>
              )}
            </span>
          ) : (
            <span className="auto-select-single-label">
              {singleValue !== undefined ? getLabelForValue(singleValue) : ""}
            </span>
          )}
        </span>

        <span className="auto-select-suffix">
          {clearable && hasSelection && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label={tr("Clear")}
              className="auto-select-clear"
              onClick={handleClear}
            >
              ×
            </span>
          )}
          <span className="auto-select-arrow" aria-hidden="true">
            ▾
          </span>
        </span>
      </button>

      {open && (
        <FloatingPortal
          root={
            context.elements.domReference?.closest<HTMLElement>(
              '[role="dialog"]',
            ) ?? undefined
          }
        >
          <FloatingFocusManager
            context={context}
            modal={false}
            initialFocus={searchable ? searchInputRef : -1}
            returnFocus
          >
            <div
              ref={setFloating}
              className={cx(
                "auto-root auto-select-menu",
                classNames?.menu,
              )}
              data-size={resolvedSize}
              data-density={resolvedDensity}
              style={{ ...floatingStyles, ...styles?.menu }}
              onKeyDown={handleKeyDown}
            >
              {searchable && (
                <div className="auto-select-search-wrap">
                  <input
                    ref={searchInputRef}
                    type="text"
                    className={cx("auto-select-search", classNames?.search)}
                    style={styles?.search}
                    aria-label={tr("Search options")}
                    placeholder={searchPlaceholder ?? tr("Search options")}
                    value={search}
                    onChange={(e) => {
                      const next = e.target.value;
                      setSearch(next);
                      setActiveIndex(-1);
                      onSearchChange?.(next);
                    }}
                  />
                </div>
              )}

              {loading && flatItems.length === 0 ? (
                <div
                  className={cx("auto-select-status", classNames?.status)}
                  style={styles?.status}
                  role="status"
                >
                  {loadingText ?? tr("Loading...")}
                </div>
              ) : loadError && flatItems.length === 0 ? (
                <div
                  className={cx(
                    "auto-select-status auto-select-error",
                    classNames?.status,
                  )}
                  style={styles?.status}
                  role="alert"
                >
                  <span>{loadError}</span>
                  <button
                    type="button"
                    className="auto-select-retry"
                    onClick={() => {
                      setLoadError(null);
                      setReloadEpoch((e) => e + 1);
                    }}
                  >
                    {tr("Retry")}
                  </button>
                </div>
              ) : flatItems.length === 0 &&
                (!loadOptions || hasLoadedOnce) ? (
                <div
                  className={cx("auto-select-status", classNames?.status)}
                  style={styles?.status}
                >
                  {emptyText ?? tr("No options")}
                </div>
              ) : (
                <div
                  id={listboxId}
                  ref={listboxRef}
                  role="listbox"
                  aria-label={ariaLabel ?? tr("Options")}
                  aria-multiselectable={props.multiple || undefined}
                  className={cx("auto-select-listbox", classNames?.listbox)}
                  style={{
                    maxHeight,
                    overflow: "auto",
                    ...styles?.listbox,
                  }}
                  onScroll={handleListboxScroll}
                  {...interactions.getFloatingProps()}
                >
                  {virtual ? (
                    <div
                      style={{
                        height: virtualizer.getTotalSize(),
                        position: "relative",
                        width: "100%",
                      }}
                    >
                      {virtualItems.map((vItem) => {
                        const item = flatItems[vItem.index];
                        if (!item) return null;
                        return (
                          <div
                            key={vItem.key}
                            style={{
                              position: "absolute",
                              top: 0,
                              left: 0,
                              width: "100%",
                              height: vItem.size,
                              transform: `translateY(${vItem.start}px)`,
                            }}
                          >
                            {renderFlatRow(item, vItem.index)}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    flatItems.map((item, idx) => renderFlatRow(item, idx))
                  )}
                </div>
              )}

              {(loadingMore || (loadError && flatItems.length > 0)) && (
                <div
                  className={cx(
                    "auto-select-footer",
                    loadError && "auto-select-error",
                    classNames?.status,
                  )}
                  style={styles?.status}
                  role={loadError ? "alert" : undefined}
                >
                  {loadingMore ? (
                    <span>{loadingText ?? tr("Loading more...")}</span>
                  ) : (
                    <>
                      <span>{loadError}</span>
                      <button
                        type="button"
                        className="auto-select-retry"
                        onClick={() => {
                          const scope = loadErrorScope;
                          setLoadError(null);
                          setLoadErrorScope(null);
                          if (scope === "more") {
                            loadNextPage();
                          } else {
                            setReloadEpoch((e) => e + 1);
                          }
                        }}
                      >
                        {tr("Retry")}
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </FloatingFocusManager>
        </FloatingPortal>
      )}
    </div>
  );
}

/**
 * Schema-friendly select component supporting grouped options
 * (`[{ label, value, group }]`), virtualized rendering, and paginated massive loading.
 */
export const AutoSelect = forwardRef(AutoSelectInner) as <
  V extends AutoSelectValue = AutoSelectValue,
>(
  props: AutoSelectProps<V> & { ref?: ForwardedRef<AutoSelectHandle> },
) => ReturnType<typeof AutoSelectInner>;
