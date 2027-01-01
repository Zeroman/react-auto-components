import { part } from "../../internal/parts";
import type { PartStyles } from "../../internal/parts";
import { AutoTip } from "../../internal/AutoTip";
import type { TipConfig } from "../../core/tip";
import { ActionContextMenu } from "../../internal/ActionContextMenu";
import { useAutoText } from "../../core/i18n";
import * as Tabs from "@radix-ui/react-tabs";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { Access, ComponentDensity, ComponentSize } from "../../core/types";
import { errorMessage, resolveHidden } from "../../core/config";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { useLibraryStyles } from "../../core/dev";
import { devWarn, racMessage } from "../../core/errors";
import type { TabsSource } from "../../core/registry";
import {
  type AutoRouteConfig,
  useAutoRoute,
  RoutePathContext,
  RouteActiveContext,
} from "../../core/navigation";
export * from "./useAutoTabsWorkspace";

export const AutoTabActiveContext = createContext<boolean>(true);

/**
 * Returns true if the enclosing AutoTab is currently active (visible).
 * Useful for rich editors or form components that need to react to tab visibility.
 */
export function useAutoTabActive(): boolean {
  return useContext(AutoTabActiveContext);
}

export interface AutoTab extends Access, TipConfig {
  /** Help shown on hover or focus without changing the tab layout. */
  tip?: ReactNode;
  id: string;
  label: string;
  /** Native tooltip and accessible description for the trigger. Defaults to `label` in equal layout. */
  title?: string;
  /** Accessible name for this tab's close button. Defaults to the translated `Close {label}`. */
  closeLabel?: string;
  icon?: ReactNode;
  badge?: ReactNode;
  hidden?: boolean | (() => boolean);
  disabled?: boolean;
  content?: ReactNode;
  /** A nested tab group rendered inside this tab's content panel. */
  children?: readonly AutoTab[];
  loading?: boolean;
  onRefresh?: () => void;
  defaultActive?: string;
  /** Shows a close button when the group also supplies `onClose`. */
  closable?: boolean;
  /** Keeps this tab left of the independently scrolling tabs in horizontal scroll layout. */
  fixed?: boolean;
}
/** Right-click action shown in a tab's context menu. Mirrors table `RowAction` items. */
export interface TabAction {
  id: string;
  label: string;
  /** Optional icon rendered before the label. */
  icon?: ReactNode;
  /** Styles the entry as destructive. */
  danger?: boolean;
  /** Renders a separator line before this entry. */
  separator?: boolean;
  hidden?: (tab: AutoTab) => boolean;
  disabled?: (tab: AutoTab) => boolean;
  onClick?: (tab: AutoTab) => void;
}
/**
 * Tab list. `value` is the path of selected ids from the root, so nested tabs are `["parent", "child"]`.
 * `mode` defaults to `"horizontal"`. `keepMounted` defaults to `true` (hidden panels stay mounted; `false` unmounts them).
 * `onChange` and `onRefresh` are not caught. A throw leaves the previously selected tab in place only if you never committed the change.
 * Disabled tabs are skipped when choosing the default selection. Hidden tabs and failed `canAccess` are removed.
 */
export interface AutoTabsProps
  extends TipConfig, PartStyles<"root" | "heading" | "list" | "tab" | "panel"> {
  /** Accessible name for the tab list. Defaults to the translated `Tabs`. */
  "aria-label"?: string;
  /** Local tab items. Pass exactly one of `items` and `source`. */
  items?: readonly AutoTab[];
  /**
   * Loads items remotely: a `({ signal }) => Promise<AutoTab[]>` function or a
   * `config.tabsSources` key. Keep a function source stable (`useCallback`) —
   * a new identity refetches. A rejection shows `error.message` with Retry.
   * An unknown key shows `RAC-TABS-SOURCE`.
   */
  source?: TabsSource | string;
  /** Optional route configuration to participate in the AutoNavigation component tree. */
  route?: AutoRouteConfig;
  /** Controlled selection path. Omit to let the tabs keep state from `defaultValue`. */
  value?: readonly string[];
  defaultValue?: readonly string[];
  /** Fires with the full path and the tab that was chosen. Not caught if it throws. */
  onChange?: (path: readonly string[], item: AutoTab) => void;
  /** Tab orientation. Use AutoMenu for hierarchical navigation. Default `"horizontal"`. */
  mode?: "horizontal" | "vertical";
  /**
   * Tab bar width distribution. Default `"scroll"`: tabs keep their content
   * width and the row scrolls on overflow. `"equal"` splits the row evenly
   * across tabs and truncates long labels — the mobile bottom-bar layout.
   * Horizontal only; ignored with `mode="vertical"`.
   */
  tabLayout?: "scroll" | "equal";
  /**
   * Default `true`: inactive panels stay mounted and keep state.
   * `false` unmounts them, so local state inside panel content is destroyed.
   */
  keepMounted?: boolean;
  /** Mount a panel on its first visit. Combine with `keepMounted` to retain visited panels. Default `false`. */
  lazy?: boolean;
  /** Set false when panels are rendered separately with AutoTabPanel. Default `true`. */
  renderPanels?: boolean;
  /** With `renderPanels={false}`, sets each trigger's `aria-controls` to this id. Pass the same value as `id` to the matching AutoTabPanel. */
  panelId?: (tabId: string) => string;
  /** Fires when a tab trigger is double-clicked. */
  onTabDoubleClick?: (
    event: ReactMouseEvent<HTMLButtonElement>,
    item: AutoTab,
  ) => void;
  /** Requests removal; the owner must update `items`. Nested groups report the full path. */
  onClose?: (path: readonly string[], item: AutoTab) => void;
  /** Right-click actions for each tab. Omit to disable the context menu. */
  tabActions?: readonly TabAction[];
  /** Primary or custom actions placed on the right side of the tabs bar. */
  actions?: ReactNode;
  /**
   * Custom content placed on the left side of the tabs bar, before the tab
   * list (top in vertical mode) — back buttons, titles or logos, the mobile
   * bottom-bar pattern.
   */
  headerExtra?: ReactNode;
  size?: ComponentSize;
  density?: ComponentDensity;
}
export function AutoTabs({
  classNames,
  styles,
  "aria-label": ariaLabel,
  items,
  source,
  route,
  value,
  defaultValue,
  onChange,
  mode = "horizontal",
  tabLayout = "scroll",
  keepMounted = true,
  lazy = false,
  renderPanels = true,
  panelId,
  onTabDoubleClick,
  onClose,
  actions,
  headerExtra,
  tabActions,
  tipComponent: ownTipComponent,
  size: ownSize,
  density: ownDensity,
}: AutoTabsProps) {
  const tr = useAutoText();
  const services = useAutoConfig();
  const parentTabActive = useAutoTabActive();
  useLibraryStyles();

  if (items !== undefined && source !== undefined) {
    devWarn(
      "AutoTabs",
      "RAC-TABS-SOURCE",
      "Both items and source were supplied to AutoTabs.",
      "Pass exactly one: local items, a source function, or a config.tabsSources key. items wins.",
    );
  }
  // Stable identity across re-renders: the not-registered fallback is created
  // once per missing key, so the fetch effect cannot loop on a fresh closure
  // and matches the React Compiler's cached behavior in the shipped build.
  // Re-registration recovers because `services.tabsSources` gets a new
  // identity when the config updates.
  const tabsSource = useMemo(() => {
    if (typeof source === "function") return source;
    if (source === undefined || items !== undefined) return undefined;
    return (
      (source && Object.hasOwn(services.tabsSources, source)
        ? services.tabsSources[source]
        : undefined) ??
      (() =>
        Promise.reject(
          new Error(
            racMessage(
              "AutoTabs",
              "RAC-TABS-SOURCE",
              `source "${source}" is not registered.`,
              `Add config.tabsSources["${source}"] on AutoConfigProvider, or pass items or a function.`,
            ),
          ),
        ))
    );
  }, [source, items, services.tabsSources]);
  const tabs = useTabsItems(items, tabsSource);

  if (route && value !== undefined) {
    devWarn(
      "AutoTabs",
      "RAC-TABS-ROUTE-VALUE",
      "Both route and value were supplied to AutoTabs.",
      "Omit value when using route-driven navigation; route owns tab selection.",
    );
  }

  const routeConfig = route
    ? {
        ...route,
        children: tabs.items.map((tab) => ({
          id: tab.id,
          disabled: tab.disabled,
          hidden: tab.hidden,
          roles: tab.roles,
          permissions: tab.permissions,
          awaitRegistration: !!tab.children?.length,
        })),
      }
    : undefined;

  const routeContext = useAutoRoute(routeConfig);

  const density =
    ownDensity ?? services.tabs?.density ?? services.density ?? "comfortable";
  const tipComponent = ownTipComponent ?? services.tabs?.tipComponent;
  const size = ownSize ?? services.tabs?.size ?? services.size ?? "medium";
  const visible = tabs.items.filter(
    (i) => !resolveHidden(i.hidden) && services.canAccess(i),
  );
  const [local, setLocal] = useState<readonly string[]>(defaultValue ?? []);
  const path = value ?? local;
  // Reconcile a removed selection: when the uncontrolled selection points at a
  // tab that is gone, hidden, disabled or inaccessible, drop it so the default
  // fallback picks the first available tab instead of resurrecting it later.
  useEffect(() => {
    if (route || value !== undefined) return;
    if (
      local.length &&
      !visible.some((i) => i.id === local[0] && !i.disabled)
    ) {
      const fallback = visible.find((i) => !i.disabled);
      setLocal(fallback ? [fallback.id] : []);
    }
  }, [route, value, local, visible]);
  const selected = route
    ? (visible.find((i) => i.id === routeContext.activeChild && !i.disabled) ??
      visible.find((i) => i.id === route.defaultChild && !i.disabled) ??
      visible.find((i) => !i.disabled))
    : (visible.find((i) => i.id === path[0] && !i.disabled) ??
      visible.find((i) => !i.disabled));
  const current = selected?.id ?? "";
  function change(next: readonly string[], item: AutoTab) {
    if (route) {
      routeContext.goto(`./${next[0]}`);
      onChange?.(next, item);
      return;
    }
    if (value === undefined) setLocal(next);
    onChange?.(next, item);
  }
  const navRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastListWidthRef = useRef<number>(-1);
  const prevCurrentRef = useRef<string | undefined>(current);
  const [overflowed, setOverflowed] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  // Equal layout never overflows: tabs shrink to split the row, so the
  // scroll affordances and overflow detection stay off entirely.
  const scrollable = mode === "horizontal" && tabLayout !== "equal";
  const fixedVisible = scrollable ? visible.filter((i) => i.fixed) : [];
  const scrollVisible = scrollable ? visible.filter((i) => !i.fixed) : visible;

  const checkScroll = useCallback(() => {
    const nav = navRef.current;
    const list = listRef.current;
    if (!nav || !list || !scrollable) {
      setOverflowed(false);
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const hasOverflow = list.scrollWidth > list.clientWidth + 1;
    setOverflowed(hasOverflow);
    if (hasOverflow) {
      setCanScrollLeft(list.scrollLeft > 1);
      setCanScrollRight(
        list.scrollLeft + list.clientWidth < list.scrollWidth - 1,
      );
    } else {
      setCanScrollLeft(false);
      setCanScrollRight(false);
    }
  }, [scrollable]);

  // Scrolls only the tab list itself. `scrollIntoView` would also scroll every
  // scrollable ancestor, so a list below the fold would yank the page on mount
  // or resize. "instant" bypasses the list's CSS `scroll-behavior: smooth`,
  // so only a user-driven tab switch animates.
  const ensureActiveTabVisible = useCallback(
    (behavior: ScrollBehavior = "instant") => {
      const list = listRef.current;
      if (!list || !scrollable) return;
      const activeEl = list.querySelector<HTMLElement>(
        '[role="tab"][data-state="active"]',
      );
      if (!activeEl) return;
      const listRect = list.getBoundingClientRect();
      const activeRect = activeEl.getBoundingClientRect();
      let delta = 0;
      if (activeRect.left < listRect.left - 0.5) {
        delta = activeRect.left - listRect.left;
      } else if (activeRect.right > listRect.right + 0.5) {
        delta = activeRect.right - listRect.right;
      } else return;
      list.scrollBy({ left: delta, behavior });
      if (behavior !== "smooth") checkScroll();
    },
    [scrollable, checkScroll],
  );

  useEffect(() => {
    if (!scrollable) {
      lastListWidthRef.current = -1;
      return;
    }
    const nav = navRef.current;
    const list = listRef.current;
    if (!nav || !list) return;
    checkScroll();
    lastListWidthRef.current = list.clientWidth;
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        checkScroll();
        if (list.clientWidth !== lastListWidthRef.current) {
          lastListWidthRef.current = list.clientWidth;
          ensureActiveTabVisible();
        }
      });
      ro.observe(nav);
      ro.observe(list);
    }
    window.addEventListener("resize", checkScroll);
    return () => {
      window.removeEventListener("resize", checkScroll);
      ro?.disconnect();
    };
  }, [checkScroll, ensureActiveTabVisible, scrollable, visible.length]);

  useEffect(() => {
    checkScroll();
  }, [checkScroll, current, visible]);

  useEffect(() => {
    const behavior = prevCurrentRef.current !== current ? "smooth" : "instant";
    prevCurrentRef.current = current;
    ensureActiveTabVisible(behavior);
  }, [current, mode, scrollable, overflowed, ensureActiveTabVisible]);

  function handleScroll(direction: "left" | "right") {
    const list = listRef.current;
    if (!list) return;
    const delta = list.clientWidth * 0.75;
    list.scrollBy({
      left: direction === "left" ? -delta : delta,
      behavior: "smooth",
    });
  }

  function renderTab(i: AutoTab) {
    return (
      <ActionContextMenu
        key={i.id}
        actions={tabActions}
        item={i}
        onSelect={(action, tab) => action.onClick?.(tab)}
      >
        <div className="auto-tab-entry" data-fixed={i.fixed || undefined}>
          <AutoTip
            content={i.tip}
            tipComponent={i.tipComponent ?? tipComponent}
          >
            <Tabs.Trigger
              data-rac-button=""
              {...part({ classNames, styles }, "tab", "auto-tab-trigger")}
              value={i.id}
              disabled={i.disabled}
              // Radix always points aria-controls at the content id it would
              // render; without built-in panels that target never exists.
              {...(renderPanels ? {} : { "aria-controls": panelId?.(i.id) })}
              title={i.title ?? (tabLayout === "equal" ? i.label : undefined)}
              onDoubleClick={(event) => onTabDoubleClick?.(event, i)}
              onKeyDown={(event) => {
                if (
                  event.key === "Delete" &&
                  i.closable &&
                  onClose &&
                  !i.disabled
                ) {
                  event.preventDefault();
                  onClose([i.id], i);
                }
              }}
            >
              {i.icon}
              {i.label}
              {i.badge != null && (
                <span className="auto-tab-badge">{i.badge}</span>
              )}
              {i.loading ? " …" : ""}
            </Tabs.Trigger>
          </AutoTip>
          {i.closable && onClose && (
            <button
              data-rac-button=""
              type="button"
              className="auto-tab-close"
              aria-label={i.closeLabel ?? tr("Close {0}", [i.label])}
              disabled={i.disabled}
              onClick={() => onClose([i.id], i)}
            >
              ×
            </button>
          )}
        </div>
      </ActionContextMenu>
    );
  }

  if (tabs.loading)
    return (
      <p className="auto-notice" role="status">
        {tr("Loading…")}
      </p>
    );
  if (tabs.error)
    return (
      <div className="auto-error" role="alert">
        {tabs.error}{" "}
        <button data-rac-button="" type="button" onClick={tabs.retry}>
          {tr("Retry")}
        </button>
      </div>
    );
  return (
    <Tabs.Root
      {...part(
        { classNames, styles },
        "root",
        `auto-root auto-tabs auto-tabs-${mode}`,
      )}
      data-size={size}
      data-density={density}
      data-tab-layout={mode === "horizontal" ? tabLayout : undefined}
      value={current}
      activationMode="manual"
      onValueChange={(v) => {
        const item = visible.find((i) => i.id === v);
        if (item) change([v], item);
      }}
      orientation={mode === "horizontal" ? "horizontal" : "vertical"}
    >
      <div {...part({ classNames, styles }, "heading", "auto-tabs-heading")}>
        {headerExtra != null && (
          <div className="auto-tabs-extra auto-tabs-leading">{headerExtra}</div>
        )}
        <div ref={navRef} className="auto-tabs-nav" data-overflow={overflowed}>
          {overflowed && (
            <button
              data-rac-button=""
              type="button"
              className="auto-tabs-scroll-btn auto-tabs-scroll-prev"
              disabled={!canScrollLeft}
              aria-label={tr("Scroll tabs left")}
              onClick={() => handleScroll("left")}
            >
              <span className="auto-icon" aria-hidden="true">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="15 18 9 12 15 6" />
                </svg>
              </span>
            </button>
          )}
          <Tabs.List
            aria-label={ariaLabel ?? tr("Tabs")}
            className="auto-tabs-list-frame"
          >
            {fixedVisible.length > 0 && (
              <div className="auto-tabs-fixed">
                {fixedVisible.map(renderTab)}
              </div>
            )}
            <div
              ref={listRef}
              {...part({ classNames, styles }, "list", "auto-tab-list")}
              onScroll={checkScroll}
            >
              {scrollVisible.map(renderTab)}
            </div>
          </Tabs.List>
          {overflowed && (
            <button
              data-rac-button=""
              type="button"
              className="auto-tabs-scroll-btn auto-tabs-scroll-next"
              disabled={!canScrollRight}
              aria-label={tr("Scroll tabs right")}
              onClick={() => handleScroll("right")}
            >
              <span className="auto-icon" aria-hidden="true">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </span>
            </button>
          )}
        </div>
        {actions != null && (
          <div className="auto-tabs-extra auto-actions">{actions}</div>
        )}
      </div>
      {renderPanels &&
        visible.map((i) => {
          const isCurrent = i.id === current;
          const effectiveActive = parentTabActive && isCurrent;
          const childRoutePath = route
            ? [...routeContext.nodePath, i.id]
            : undefined;
          const panelContent = (
            <>
              {i.onRefresh && (
                <button data-rac-button="" type="button" onClick={i.onRefresh}>
                  {tr("Refresh {0}", [i.label])}
                </button>
              )}
              {i.children ? (
                <AutoTabs
                  items={i.children}
                  route={route ? { defaultChild: i.defaultActive } : undefined}
                  tipComponent={tipComponent}
                  value={
                    !route && isCurrent && path.length > 1
                      ? path.slice(1)
                      : undefined
                  }
                  defaultValue={i.defaultActive ? [i.defaultActive] : undefined}
                  keepMounted={keepMounted}
                  lazy={lazy}
                  onClose={
                    onClose
                      ? (next, item) => onClose([i.id, ...next], item)
                      : undefined
                  }
                  size={size}
                  density={density}
                  onChange={
                    route
                      ? (next, item) => onChange?.([i.id, ...next], item)
                      : (next, item) => change([i.id, ...next], item)
                  }
                />
              ) : (
                i.content
              )}
            </>
          );

          return (
            <VisitedPanel
              key={i.id}
              active={effectiveActive}
              lazy={lazy}
              keepMounted={keepMounted}
            >
              <Tabs.Content
                value={i.id}
                forceMount={keepMounted ? true : undefined}
                hidden={!effectiveActive}
                {...part({ classNames, styles }, "panel", "auto-tab-content")}
              >
                <AutoTabActiveContext value={effectiveActive}>
                  <RouteActiveContext value={effectiveActive}>
                    {childRoutePath ? (
                      <RoutePathContext value={childRoutePath}>
                        {panelContent}
                      </RoutePathContext>
                    ) : (
                      panelContent
                    )}
                  </RouteActiveContext>
                </AutoTabActiveContext>
              </Tabs.Content>
            </VisitedPanel>
          );
        })}
    </Tabs.Root>
  );
}

function useTabsItems(
  items: readonly AutoTab[] | undefined,
  source: TabsSource | undefined,
): {
  items: readonly AutoTab[];
  loading: boolean;
  error: string;
  retry: () => void;
} {
  const [loaded, setLoaded] = useState<readonly AutoTab[]>([]);
  const [loading, setLoading] = useState(!!source && items === undefined);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const enabled = !!source && items === undefined;
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    setLoading(true);
    setError("");
    Promise.resolve()
      .then(() => source!({ signal: controller.signal }))
      .then((list) => {
        if (!controller.signal.aborted)
          setLoaded(Array.isArray(list) ? (list as readonly AutoTab[]) : []);
      })
      .catch((e: unknown) => {
        if (!controller.signal.aborted) setError(errorMessage(e));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [enabled, version, source]);
  return {
    items: items ?? loaded,
    loading: enabled && loading,
    error: enabled ? error : "",
    retry: useCallback(() => setVersion((v) => v + 1), []),
  };
}

export interface AutoTabPanelProps {
  /** Whether this panel is selected. Drive it from the same state as AutoTabs. */
  active: boolean;
  /** Keep inactive visited panels mounted. Default `true`. */
  keepMounted?: boolean;
  /** Do not mount children until the first activation. Default `false`. */
  lazy?: boolean;
  /** Element id. Pass the value of AutoTabs `panelId(tabId)` so its trigger points here. */
  id?: string;
  /** Accessible name of the panel, for example the tab label. */
  "aria-label"?: string;
  className?: string;
  children?: ReactNode;
}

/** A panel rendered outside AutoTabs, with the same visibility and mounting semantics as built-in panels. */
export function AutoTabPanel({
  active,
  keepMounted = true,
  lazy = false,
  id,
  "aria-label": ariaLabel,
  className,
  children,
}: AutoTabPanelProps) {
  return (
    <VisitedPanel active={active} lazy={lazy} keepMounted={keepMounted}>
      <div
        id={id}
        role="tabpanel"
        aria-label={ariaLabel}
        className={className ?? "auto-tab-content"}
        hidden={!active}
        aria-hidden={!active}
      >
        <AutoTabActiveContext value={active}>{children}</AutoTabActiveContext>
      </div>
    </VisitedPanel>
  );
}

function VisitedPanel({
  active,
  lazy,
  keepMounted,
  children,
}: {
  active: boolean;
  lazy: boolean;
  keepMounted: boolean;
  children: ReactNode;
}) {
  const [visited, setVisited] = useState(active);
  useEffect(() => {
    if (active) setVisited(true);
  }, [active]);
  return active || (keepMounted && (!lazy || visited)) ? children : null;
}
