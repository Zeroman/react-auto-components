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
} from "@floating-ui/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ForwardedRef,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { useAutoText } from "../../core/i18n";
import { useEscapeLayer } from "../../internal/escapeLayer";
import { copyPortalTheme } from "../../internal/portalTheme";
import {
  buildFlatSelectItems,
  createOptionFilter,
  mergeUniqueOptions,
} from "./grouping";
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
    searchable,
    filterOption,
    clearable,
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

  const selectType = props.type ?? "select";
  const isInline =
    selectType === "checkbox" ||
    selectType === "radio" ||
    selectType === "segment";
  const isMultiple =
    selectType === "checkbox" ||
    ((selectType === "select" || selectType === "segment") &&
      Boolean(props.multiple));
  const effectiveSearchable =
    searchable ?? (!isInline || Boolean(loadOptions));
  const effectiveClearable = clearable ?? true;

  const resolvedSize = size ?? services.size ?? "medium";
  const resolvedDensity = density ?? services.density ?? "comfortable";
  const effectiveDebounce = searchDebounceMs ?? (loadOptions ? 250 : 0);
  const isControlled = Object.hasOwn(props, "value");

  const [open, setOpenState] = useState(false);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);

  // Uncontrolled state for single and multiple modes
  const [localSingle, setLocalSingle] = useState<V | undefined>(() =>
    !isMultiple &&
    props.defaultValue !== undefined &&
    props.defaultValue !== null &&
    !Array.isArray(props.defaultValue)
      ? (props.defaultValue as V)
      : undefined,
  );
  const [localMulti, setLocalMulti] = useState<V[]>(() =>
    isMultiple && Array.isArray(props.defaultValue)
      ? [...props.defaultValue]
      : [],
  );

  // Remote loading state
  const [remoteOptions, setRemoteOptions] = useState<AutoSelectOption<V>[]>([]);
  const [remoteOptionsSearch, setRemoteOptionsSearch] = useState<string | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorSearch, setLoadErrorSearch] = useState<string | null>(null);
  const [loadErrorScope, setLoadErrorScope] = useState<
    "initial" | "more" | null
  >(null);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(-1);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);
  const [reloadEpoch, setReloadEpoch] = useState(0);

  // Cache selected options so labels stay visible across remote searches/pages
  const [pinnedOptions, setPinnedOptions] = useState<AutoSelectOption<V>[]>([]);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const inlineRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    if (disabled && open) setOpen(false);
  }, [disabled, open, setOpen]);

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
    if (!open && !loadOnMount && !isInline) return;

    loadAbortRef.current?.abort();
    loadMoreAbortRef.current?.abort();

    const controller = new AbortController();
    loadAbortRef.current = controller;

    setLoading(true);
    setLoadingMore(false);
    setLoadError(null);
    setLoadErrorSearch(null);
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
              ? incoming.length > 0 && incoming.length < res.total
              : incoming.length >= pageSize;
        setRemoteOptions([...incoming]);
        setRemoteOptionsSearch(debouncedSearch);
        setPage(0);
        setHasMore(inferredHasMore);
        setHasLoadedOnce(true);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setLoadError(err instanceof Error ? err.message : String(err));
        setLoadErrorSearch(debouncedSearch);
        setLoadErrorScope("initial");
        setLoading(false);
        setHasLoadedOnce(true);
      });

    return () => {
      controller.abort();
      loadMoreAbortRef.current?.abort();
    };
  }, [
    loadOptions,
    open,
    loadOnMount,
    isInline,
    debouncedSearch,
    pageSize,
    reloadEpoch,
  ]);

  const loadNextPage = useCallback(
    (retry = false) => {
      if (
        !loadOptions ||
        loading ||
        loadingMore ||
        !hasMore ||
        (loadError && !retry) ||
        search !== debouncedSearch ||
        remoteOptionsSearch !== search
      )
        return;
      const nextPage = page + 1;
      const controller = new AbortController();
      loadMoreAbortRef.current?.abort();
      loadMoreAbortRef.current = controller;

      setLoadingMore(true);
      setLoadError(null);
      setLoadErrorSearch(null);
      setLoadErrorScope(null);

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
          setRemoteOptions((prev) => mergeUniqueOptions(prev, incoming));
          const nextHasMore =
            res.hasMore !== undefined
              ? res.hasMore
              : res.total !== undefined
                ? incoming.length > 0 &&
                  nextPage * pageSize + incoming.length < res.total
                : incoming.length >= pageSize;
          setHasMore(nextHasMore);
          setPage(nextPage);
          setLoadingMore(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          setLoadError(err instanceof Error ? err.message : String(err));
          setLoadErrorSearch(debouncedSearch);
          setLoadErrorScope("more");
          setLoadingMore(false);
        });
    },
    [
      loadOptions,
      loading,
      loadingMore,
      hasMore,
      loadError,
      page,
      debouncedSearch,
      pageSize,
      search,
      remoteOptionsSearch,
    ],
  );

  const filterLocal = useMemo(
    () => options && createOptionFilter(options),
    [options],
  );
  const localMatches = useMemo(
    () => filterLocal?.(search, filterOption),
    [filterLocal, search, filterOption],
  );
  // The server already filtered remote pages. Keep local matches first.
  const activeSourceOptions = useMemo(() => {
    if (!loadOptions) return localMatches ?? [];
    const remote = remoteOptionsSearch === search ? remoteOptions : [];
    return localMatches ? mergeUniqueOptions(localMatches, remote) : remote;
  }, [loadOptions, localMatches, remoteOptionsSearch, search, remoteOptions]);

  const currentLoadError = loadErrorSearch === search ? loadError : null;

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

  // Clearing a local search restores the same group headers and row keys.
  const unfiltered = useMemo(
    () => (!loadOptions && options ? buildFlatSelectItems(options) : undefined),
    [loadOptions, options],
  );
  const flatItems = useMemo(
    () =>
      unfiltered && activeSourceOptions === options
        ? unfiltered
        : buildFlatSelectItems(activeSourceOptions),
    [activeSourceOptions, unfiltered, options],
  );

  // Current selected values
  const singleValue: V | undefined = !isMultiple
    ? isControlled
      ? ((props.value as V | null | undefined) ?? undefined)
      : localSingle
    : undefined;

  const multiValues: readonly V[] = isMultiple
    ? isControlled
      ? Array.isArray(props.value)
        ? props.value
        : []
      : localMulti
    : [];

  const isSelected = useCallback(
    (val: V): boolean => {
      if (isMultiple) {
        return multiValues.some((v) => Object.is(v, val));
      }
      return singleValue !== undefined && Object.is(singleValue, val);
    },
    [isMultiple, multiValues, singleValue],
  );

  const hasSelection = isMultiple
    ? multiValues.length > 0
    : singleValue !== undefined;

  const pinOptions = useCallback(
    (optionsToPin: readonly AutoSelectOption<V>[]) => {
      if (optionsToPin.length === 0) return;
      setPinnedOptions((prev) => {
        const indexes = new Map(
          prev.map((option, index) => [option.value, index]),
        );
        let next: AutoSelectOption<V>[] | undefined;
        for (const option of optionsToPin) {
          const index = indexes.get(option.value);
          if (index !== undefined) {
            if ((next ?? prev)[index] === option) continue;
            next ??= [...prev];
            next[index] = option;
          } else {
            next ??= [...prev];
            indexes.set(option.value, next.length);
            next.push(option);
          }
        }
        return next ?? prev;
      });
    },
    [],
  );

  useEffect(() => {
    const values = isMultiple
      ? multiValues
      : singleValue === undefined
        ? []
        : [singleValue];
    const optionsToPin = values
      .map((value) => optionMap.get(value))
      .filter((option): option is AutoSelectOption<V> => option !== undefined);
    pinOptions(optionsToPin);
  }, [isMultiple, multiValues, singleValue, optionMap, pinOptions]);

  const commitSingle = useCallback(
    (nextVal: V | undefined, opt: AutoSelectOption<V> | undefined) => {
      if (isMultiple) return;
      if (opt) pinOptions([opt]);
      if (!isControlled) {
        setLocalSingle(nextVal);
      }
      (
        props.onChange as
          | ((
              value: V | undefined,
              option: AutoSelectOption<V> | undefined,
            ) => void)
          | undefined
      )?.(nextVal, opt);
    },
    [isMultiple, props.onChange, pinOptions, isControlled],
  );

  const commitMulti = useCallback(
    (nextVals: V[], opts: AutoSelectOption<V>[]) => {
      if (!isMultiple) return;
      pinOptions(opts);
      if (!isControlled) {
        setLocalMulti(nextVals);
      }
      (
        props.onChange as
          | ((value: V[], options: AutoSelectOption<V>[]) => void)
          | undefined
      )?.(nextVals, opts);
    },
    [isMultiple, props.onChange, pinOptions, isControlled],
  );

  const handleSelectOption = useCallback(
    (opt: AutoSelectOption<V>) => {
      if (disabled || opt.disabled) return;
      if (isMultiple) {
        const exists = multiValues.some((v) => Object.is(v, opt.value));
        const nextVals = exists
          ? multiValues.filter((v) => !Object.is(v, opt.value))
          : [...multiValues, opt.value];
        const nextOpts = nextVals
          .map((v) => (Object.is(v, opt.value) ? opt : optionMap.get(v)))
          .filter((o): o is AutoSelectOption<V> => o !== undefined);
        commitMulti(nextVals, nextOpts);
      } else {
        const isAlreadySelected =
          singleValue !== undefined && Object.is(singleValue, opt.value);
        if (isInline && effectiveClearable && isAlreadySelected) {
          commitSingle(undefined, undefined);
        } else {
          commitSingle(opt.value, opt);
        }
        if (!isInline) {
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    },
    [
      disabled,
      isMultiple,
      isInline,
      effectiveClearable,
      singleValue,
      multiValues,
      optionMap,
      commitMulti,
      commitSingle,
      setOpen,
    ],
  );

  const handleClear = useCallback(
    (e?: MouseEvent | KeyboardEvent) => {
      e?.stopPropagation();
      if (disabled) return;
      if (isMultiple) {
        commitMulti([], []);
      } else {
        commitSingle(undefined, undefined);
      }
      if (e && e.type === "keydown") {
        triggerRef.current?.focus();
      }
    },
    [disabled, isMultiple, commitMulti, commitSingle],
  );

  const handleRemoveTag = useCallback(
    (val: V, e: MouseEvent | KeyboardEvent) => {
      e.stopPropagation();
      if (disabled || !isMultiple) return;
      const nextVals = multiValues.filter((v) => !Object.is(v, val));
      const nextOpts = nextVals
        .map((v) => optionMap.get(v))
        .filter((o): o is AutoSelectOption<V> => o !== undefined);
      commitMulti(nextVals, nextOpts);
      if (e.type === "keydown") {
        triggerRef.current?.focus();
      }
    },
    [disabled, isMultiple, multiValues, optionMap, commitMulti],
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
    useDismiss(context, { escapeKey: false }),
  ]);
  useEscapeLayer(
    open,
    () => triggerRef.current,
    () => {
      setOpen(false);
      triggerRef.current?.focus();
    },
  );

  const setReference = useCallback(
    (node: HTMLButtonElement | null) => {
      refs.setReference(node);
    },
    [refs],
  );
  const setFloating = useCallback(
    (node: HTMLDivElement | null) => {
      refs.setFloating(node);
      copyPortalTheme(node, refs.domReference.current as Element | null);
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
  const [virtualContentWidth, setVirtualContentWidth] = useState(0);

  // Virtualized rows are position:absolute and do not contribute intrinsic width.
  // Expand the listbox width from rendered labels so narrow triggers don't clip options.
  useEffect(() => {
    if (!open) setVirtualContentWidth(0);
  }, [open, search]);

  useLayoutEffect(() => {
    if (!open || !virtual) return;
    const listbox = listboxRef.current;
    if (!listbox) return;
    let maxOverflow = 0;
    for (const label of listbox.querySelectorAll<HTMLElement>(
      ".auto-select-option-label",
    )) {
      const overflow = label.scrollWidth - label.clientWidth;
      if (overflow > maxOverflow) maxOverflow = overflow;
    }
    if (maxOverflow <= 1) return;
    const next = Math.ceil(listbox.clientWidth + maxOverflow);
    setVirtualContentWidth((prev) => (next > prev + 1 ? next : prev));
  }, [open, virtual, virtualItems]);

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
    if (open && effectiveSearchable && !isInline) {
      const id = requestAnimationFrame(() => {
        searchInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(id);
    }
  }, [open, effectiveSearchable, isInline]);

  // Imperative handle
  useImperativeHandle(
    ref,
    () => ({
      focus: () => {
        if (isInline) {
          inlineRef.current
            ?.querySelector<HTMLElement>(
              "input:not(:disabled), button:not(:disabled)",
            )
            ?.focus();
        } else {
          triggerRef.current?.focus();
        }
      },
      open: () => {
        if (!isInline) setOpen(true);
      },
      close: () => {
        if (!isInline) setOpen(false);
      },
      clear: () => handleClear(),
      reload: () => {
        setLoadError(null);
        setReloadEpoch((e) => e + 1);
      },
    }),
    [isInline, setOpen, handleClear],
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
        if (
          e.target !== triggerRef.current &&
          e.target !== searchInputRef.current
        )
          return;
        if (virtual && !virtualItems.some((item) => item.index === activeIndex))
          return;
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
      virtualItems,
      handleSelectOption,
    ],
  );

  const getLabelForValue = (val: V): string => {
    const opt = optionMap.get(val);
    if (opt) return opt.label;
    if (resolveLabel) return resolveLabel(val);
    return String(val);
  };

  const loadingForCurrentSearch = Boolean(
    loadOptions &&
    !currentLoadError &&
    (loading || remoteOptionsSearch !== search),
  );
  const showLoadingStatus = loadingForCurrentSearch && flatItems.length === 0;
  const showErrorStatus = Boolean(currentLoadError) && flatItems.length === 0;
  const showEmptyStatus =
    flatItems.length === 0 &&
    (!loadOptions || hasLoadedOnce) &&
    !showLoadingStatus &&
    !showErrorStatus;
  const showListbox =
    !showLoadingStatus && !showErrorStatus && !showEmptyStatus;
  const showFooterLoading =
    loadingMore || (loadingForCurrentSearch && flatItems.length > 0);

  const activeItemId =
    open &&
    showListbox &&
    activeIndex >= 0 &&
    (!virtual || virtualItems.some((item) => item.index === activeIndex)) &&
    flatItems[activeIndex]?.kind === "option"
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
        data-rac-button=""
        key={item.key}
        id={`${controlId}-opt-${index}`}
        type="button"
        role="option"
        aria-selected={selected}
        aria-disabled={opt.disabled || undefined}
        disabled={opt.disabled}
        data-active={active || undefined}
        data-selected={selected || undefined}
        title={typeof opt.label === "string" ? opt.label : undefined}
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
            {isMultiple && (
              <span
                className={cx(
                  "auto-select-option-checkbox",
                  selected && "is-checked",
                )}
                aria-hidden="true"
              >
                {selected ? "✓" : ""}
              </span>
            )}
            <span className="auto-select-option-label">{opt.label}</span>
            {!isMultiple && selected && (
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
    isMultiple && maxTagCount !== undefined && maxTagCount >= 0
      ? multiValues.slice(0, maxTagCount)
      : multiValues;
  const hiddenTagCount =
    isMultiple && maxTagCount !== undefined && maxTagCount >= 0
      ? Math.max(0, multiValues.length - maxTagCount)
      : 0;

  // When the consumer did not supply a name, describe the selection explicitly
  // so nested × / clear controls are not concatenated into the combobox name.
  const triggerAriaLabel = (() => {
    if (ariaLabel) return ariaLabel;
    if (ariaLabelledBy) return undefined;
    if (!hasSelection) return undefined;
    if (isMultiple) {
      return multiValues.map((val) => getLabelForValue(val)).join(", ");
    }
    return singleValue !== undefined ? getLabelForValue(singleValue) : undefined;
  })();

  const statusNode = showLoadingStatus ? (
    <div
      className={cx("auto-select-status", classNames?.status)}
      style={styles?.status}
      role="status"
    >
      {loadingText ?? tr("Loading...")}
    </div>
  ) : showErrorStatus ? (
    <div
      className={cx(
        "auto-select-status auto-select-error",
        classNames?.status,
      )}
      style={styles?.status}
      role="alert"
    >
      <span>{currentLoadError}</span>
      <button
        data-rac-button=""
        type="button"
        disabled={disabled}
        className="auto-select-retry"
        onClick={() => {
          setLoadError(null);
          setLoadErrorSearch(null);
          setReloadEpoch((e) => e + 1);
        }}
      >
        {tr("Retry")}
      </button>
    </div>
  ) : showEmptyStatus ? (
    <div
      className={cx("auto-select-status", classNames?.status)}
      style={styles?.status}
    >
      {emptyText ?? tr("No options")}
    </div>
  ) : null;

  const footerNode =
    showFooterLoading || (currentLoadError && flatItems.length > 0) ? (
      <div
        className={cx(
          "auto-select-footer",
          currentLoadError && "auto-select-error",
          classNames?.status,
        )}
        style={styles?.status}
        role={currentLoadError ? "alert" : undefined}
      >
        {showFooterLoading ? (
          <span>
            {loadingText ??
              tr(loadingMore ? "Loading more..." : "Loading...")}
          </span>
        ) : (
          <>
            <span>{currentLoadError}</span>
            <button
              data-rac-button=""
              type="button"
              disabled={disabled}
              className="auto-select-retry"
              onClick={() => {
                const scope = loadErrorScope;
                setLoadError(null);
                setLoadErrorSearch(null);
                setLoadErrorScope(null);
                if (scope === "more") {
                  loadNextPage(true);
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
    ) : null;

  if (isInline) {
    const showClearButton =
      isMultiple && effectiveClearable && hasSelection && !disabled;
    const inlineClearInSegmentRow =
      selectType === "segment" && !effectiveSearchable && showClearButton;
    const showToolbar =
      effectiveSearchable || (showClearButton && !inlineClearInSegmentRow);
    const radioName = name ?? controlId;
    return (
      <div
        className={cx(
          "auto-root auto-select",
          `auto-select-${selectType}`,
          className,
          classNames?.root,
        )}
        style={{ ...style, ...styles?.root }}
        data-type={selectType}
        data-multiple={isMultiple}
        data-selected-count={isMultiple ? multiValues.length : Number(hasSelection)}
        data-size={resolvedSize}
        data-density={resolvedDensity}
        data-disabled={disabled || undefined}
        data-testid={dataTestId ?? `rac-select-${controlId}`}
      >
        {showToolbar && (
          <div className="auto-select-inline-toolbar">
            {effectiveSearchable && (
              <input
                ref={searchInputRef}
                type="text"
                disabled={disabled}
                className={cx("auto-select-search", classNames?.search)}
                style={styles?.search}
                aria-label={tr("Search options")}
                aria-describedby={ariaDescribedBy}
                aria-invalid={ariaInvalid}
                placeholder={searchPlaceholder ?? tr("Search options")}
                value={search}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearch(next);
                  setActiveIndex(-1);
                  onSearchChange?.(next);
                }}
              />
            )}
            {showClearButton && (
              <button
                data-rac-button=""
                type="button"
                aria-label={tr("Clear")}
                className="auto-select-inline-clear"
                onClick={handleClear}
              >
                {tr("Clear")}
              </button>
            )}
          </div>
        )}

        {statusNode ??
          (() => {
            const inlineControl = (
              <div
                id={controlId}
            ref={inlineRef}
            role={isMultiple ? "group" : "radiogroup"}
            aria-label={ariaLabel}
            aria-labelledby={ariaLabelledBy}
            aria-describedby={ariaDescribedBy}
            aria-invalid={ariaInvalid}
            className={cx(
              selectType === "segment"
                ? "auto-select-segment-track"
                : "auto-select-inline-list",
              classNames?.listbox,
            )}
            style={styles?.listbox}
          >
            {flatItems.map((item) => {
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
              const itemDisabled = disabled || Boolean(opt.disabled);
              if (selectType === "segment") {
                return (
                  <button
                    data-rac-button=""
                    key={item.key}
                    type="button"
                    role={isMultiple ? "checkbox" : "radio"}
                    aria-checked={selected}
                    disabled={itemDisabled}
                    data-selected={selected || undefined}
                    aria-describedby={ariaDescribedBy}
                    aria-invalid={ariaInvalid}
                    className={cx(
                      "auto-select-segment-item",
                      selected && "is-selected",
                      itemDisabled && "is-disabled",
                      classNames?.option,
                    )}
                    style={styles?.option}
                    onClick={() => handleSelectOption(opt)}
                  >
                    {renderOption ? (
                      renderOption(opt, { selected, active: false })
                    ) : (
                      <span className="auto-select-segment-label">
                        {opt.label}
                      </span>
                    )}
                  </button>
                );
              }
              return (
                <label
                  key={item.key}
                  data-selected={selected || undefined}
                  className={cx(
                    "auto-select-choice",
                    selected && "is-selected",
                    itemDisabled && "is-disabled",
                    classNames?.option,
                  )}
                  style={styles?.option}
                >
                  <input
                    type={selectType}
                    name={selectType === "radio" ? radioName : name}
                    value={String(opt.value)}
                    checked={selected}
                    disabled={itemDisabled}
                    aria-describedby={ariaDescribedBy}
                    aria-invalid={ariaInvalid}
                    onClick={() => {
                      if (
                        selectType === "radio" &&
                        selected &&
                        effectiveClearable
                      ) {
                        handleSelectOption(opt);
                      }
                    }}
                    onChange={() => {
                      if (selectType !== "radio" || !selected) {
                        handleSelectOption(opt);
                      }
                    }}
                  />
                  {renderOption ? (
                    renderOption(opt, { selected, active: false })
                  ) : (
                    <span className="auto-select-choice-label">
                      {opt.label}
                    </span>
                  )}
                </label>
              );
            })}
              </div>
            );
            return inlineClearInSegmentRow ? (
              <div className="auto-select-segment-row">
                {inlineControl}
                <button
                  data-rac-button=""
                  type="button"
                  aria-label={tr("Clear")}
                  className="auto-select-inline-clear"
                  onClick={handleClear}
                >
                  {tr("Clear")}
                </button>
              </div>
            ) : (
              inlineControl
            );
          })()}

        {footerNode ??
          (loadOptions &&
            hasMore &&
            !loading &&
            !loadingMore &&
            !currentLoadError && (
              <div
                className={cx("auto-select-footer", classNames?.status)}
                style={styles?.status}
              >
                <button
                  data-rac-button=""
                  type="button"
                  disabled={disabled}
                  className="auto-select-retry"
                  onClick={() => loadNextPage(true)}
                >
                  {tr("Load more")}
                </button>
              </div>
            ))}
      </div>
    );
  }

  return (
    <div
      className={cx("auto-root auto-select", className, classNames?.root)}
      style={{ ...style, ...styles?.root }}
      data-type={selectType}
      data-multiple={isMultiple}
      data-selected-count={isMultiple ? multiValues.length : Number(hasSelection)}
      data-size={resolvedSize}
      data-density={resolvedDensity}
      data-open={open || undefined}
      data-disabled={disabled || undefined}
      data-testid={dataTestId ?? `rac-select-${controlId}`}
    >
      {name &&
        (isMultiple ? (
          multiValues.map((v, i) => (
            <input
              key={`${String(v)}-${i}`}
              type="hidden"
              name={name}
              value={String(v)}
              disabled={disabled}
            />
          ))
        ) : (
          <input
            type="hidden"
            name={name}
            value={singleValue !== undefined ? String(singleValue) : ""}
            disabled={disabled}
          />
        ))}

      <button
        data-rac-button=""
        id={controlId}
        ref={mergedTriggerRef}
        type="button"
        role="combobox"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open && showListbox ? listboxId : undefined}
        aria-activedescendant={activeItemId}
        aria-label={triggerAriaLabel}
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
          ) : isMultiple ? (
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
                      tabIndex={0}
                      aria-label={tr("Remove")}
                      className="auto-select-tag-remove"
                      onClick={(e) => handleRemoveTag(val, e)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleRemoveTag(val, e);
                        }
                      }}
                    >
                      <span aria-hidden="true">×</span>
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
          {effectiveClearable && hasSelection && !disabled && (
            <span
              role="button"
              tabIndex={0}
              aria-label={tr("Clear")}
              className="auto-select-clear"
              onClick={handleClear}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  handleClear(e);
                }
              }}
            >
              <span aria-hidden="true">×</span>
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
              'dialog, [role="dialog"]',
            ) ?? undefined
          }
        >
          <FloatingFocusManager
            context={context}
            modal={false}
            initialFocus={effectiveSearchable ? searchInputRef : -1}
            returnFocus
          >
            <div
              ref={setFloating}
              className={cx("auto-root auto-select-menu", classNames?.menu)}
              data-size={resolvedSize}
              data-density={resolvedDensity}
              style={{ ...floatingStyles, ...styles?.menu }}
              {...interactions.getFloatingProps({ onKeyDown: handleKeyDown })}
            >
              {effectiveSearchable && (
                <div className="auto-select-search-wrap">
                  <input
                    ref={searchInputRef}
                    type="text"
                    className={cx("auto-select-search", classNames?.search)}
                    style={styles?.search}
                    aria-label={tr("Search options")}
                    aria-describedby={ariaDescribedBy}
                    aria-invalid={ariaInvalid}
                    aria-controls={showListbox ? listboxId : undefined}
                    aria-activedescendant={activeItemId}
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

              {statusNode ?? (
                <div
                  id={listboxId}
                  ref={listboxRef}
                  role="listbox"
                  aria-label={ariaLabel ?? tr("Options")}
                  aria-multiselectable={isMultiple || undefined}
                  className={cx("auto-select-listbox", classNames?.listbox)}
                  style={{
                    maxHeight,
                    overflowX: "hidden",
                    overflowY: "auto",
                    ...(virtual && virtualContentWidth > 0
                      ? { width: virtualContentWidth, maxWidth: "100%" }
                      : undefined),
                    ...styles?.listbox,
                  }}
                  onScroll={handleListboxScroll}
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

              {footerNode}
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
