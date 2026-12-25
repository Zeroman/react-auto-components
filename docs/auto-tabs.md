# AutoTabs

**English** | [简体中文](i18n/zh-CN/auto-tabs.md) | [繁體中文](i18n/zh-TW/auto-tabs.md) | [日本語](i18n/ja/auto-tabs.md) | [한국어](i18n/ko/auto-tabs.md) | [Español](i18n/es/auto-tabs.md) | [Français](i18n/fr/auto-tabs.md) | [Deutsch](i18n/de/auto-tabs.md) | [Português (Brasil)](i18n/pt-BR/auto-tabs.md) | [Русский](i18n/ru/auto-tabs.md)

Tab list. Nested tabs are another `AutoTabs` fed by `children`, not a menu. Use [AutoMenu](auto-menu.md) for a sidebar.


Each tab accepts `tip: ReactNode` for help on hover or focus, without changing layout. `tipComponent` can be passed to AutoTabs or a tab; nested groups inherit the parent component. Leave `tip` unset by default: a floating tooltip can cover neighboring entries and intercept clicks. Set it only where an entry genuinely needs explanation.

Resolution order is the item/field/column parameter, the owning component parameter, provider component defaults (`config.tabs`, `config.form`, `config.table`, or `config.menu`), shared `AutoConfigProvider.config.tipComponent`, then built-in `DefaultTip`. Custom components receive `{ content, children, placement }` (`AutoTipProps`) and must preserve the trigger events, ref and accessibility props. Tooltips are rendered through internal integration; `DefaultTip` is exported as the built-in floating fallback (uses a portal, supports Escape, and keeps the trigger in place).


```tsx
import { AutoConfigProvider, AutoTabs, DefaultTip, type AutoTipProps } from "@zeroman.yang/react-auto-components";

function AppTip(props: AutoTipProps) {
  return <DefaultTip {...props} placement="bottom" />;
}

<AutoConfigProvider config={{ tipComponent: AppTip }}>
  <AutoTabs items={[{ id: "mock", label: "Mock", tip: "Runs in the browser" }]} />
</AutoConfigProvider>
```

## Usage

```tsx
import { AutoTabs } from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";

<AutoTabs
  items={[
    { id: "one", label: "One", content: <p>First</p> },
    { id: "two", label: "Two", content: <p>Second</p>, disabled: true },
  ]}
/>
```

`headerExtra` places content on the left of the tab row and `actions` on the right — with `tabLayout="equal"` this is the mobile bottom-bar pattern:

```tsx
<AutoTabs
  tabLayout="equal"
  headerExtra={<button type="button">Back</button>}
  actions={<button type="button">More</button>}
  items={[
    { id: "home", label: "Home", content: <p>Home</p> },
    { id: "me", label: "Me", content: <p>Me</p> },
  ]}
/>
```

## Behavior and props

| Prop | Behavior |
| --- | --- |
| `items` | Each tab needs a stable `id`. `hidden` (boolean or function) and a failed `canAccess` remove the tab. |
| `source` | Loads items remotely: a `({ signal }) => Promise<AutoTab[]>` function or a `config.tabsSources` key. Loading shows a status line; a rejection shows `error.message` with Retry; an unknown key shows `RAC-TABS-SOURCE`. The unknown-key error source is stable per key, so registering the key later recovers automatically and Retry always refetches. Pass only one of `items` and `source`; with `route`, the loaded items become route children once they arrive. |
| `route` | Optional `AutoRouteConfig` (`{ name?: string, defaultChild?: string }`). Participates in the [AutoNavigation](auto-navigation.md) component tree; active tab is driven by route state, and clicking a tab calls `goto()`. |
| `value` | Controlled path of ids from the root. Nested selection is `["parent", "child"]`. Mutually exclusive with `route` (`RAC-TABS-ROUTE-VALUE`). |
| `defaultValue` | Uncontrolled initial path. |
| `onChange(path, item)` | **Not caught.** If it throws, React reports the error and the last committed path stays when the component is controlled by you. |
| `mode` | Default `"horizontal"`. `"vertical"` stacks the tab list. |
| `tabLayout` | Default `"scroll"`: tabs keep their content width and the row scrolls on overflow. `"equal"` splits the row evenly across all tabs — the mobile bottom-bar layout. Long labels truncate with an ellipsis and keep the full text in a `title` tooltip. Horizontal only; ignored with `mode="vertical"`. |
| `keepMounted` | Default `true`: inactive panels stay mounted and keep local state. `false` unmounts them. |
| `onRefresh` | When set, a refresh button is rendered for that tab. **Not caught.** |
| `loading` | Appends an ellipsis to the tab label. It does not block selection. |
| `size`, `density` | Override the provider. Tabs read `config.tabs`, then `config.density` / `config.size`. |
| `disabled` | The tab stays visible and cannot be selected. The default selection skips disabled tabs. |
| `closable` | With `onClose`, the tab shows a close button. Delete on the focused tab requests the same close. |
| `fixed` | In horizontal scroll layout, keeps the tab in a stable group on the left while the remaining tabs scroll independently. Fixed does not change `closable`; vertical and equal layouts ignore it. |
| `onClose(path, item)` | Asks the owner to remove the tab. **Not caught.** Nested groups pass the full path. The owner updates `items`. |
| `lazy` | Default `false`. `true` mounts a panel on its first visit. |
| `renderPanels` | Default `true`. Set `false` to render only the tab bar and place content in `AutoTabPanel` elsewhere in the layout. |
| `panelId` | With `renderPanels={false}`, `(tabId) => string` sets each trigger's `aria-controls`; pass the same value as `id` to the matching `AutoTabPanel`. Without it triggers carry no `aria-controls`, instead of Radix's reference to a panel that never renders. |
| `aria-label` | Accessible name for the tab list; defaults to the translated `Tabs`. |
| `title`, `closeLabel` | Per-tab native tooltip and close-button accessible name. `title` overrides the equal-layout fallback; `closeLabel` overrides translated `Close {label}`. |
| `onTabDoubleClick(event, item)` | Double-click handler on a tab trigger, without querying rendered DOM. |
| `actions` | Primary or custom actions placed on the right side of the tab bar. |
| `headerExtra` | Custom content placed on the left side of the tab bar, before the tab list (top in vertical mode) — back buttons, titles or logos, the mobile bottom-bar pattern. |
| `extra` | **Deprecated.** Overlaps with `actions`: both render on the right side, in order. Use `actions`; `extra` will be removed in the next minor release. |
| `tabActions` | Right-click actions for each tab. Entries support `icon`, `danger`, `separator`, `disabled`, and `hidden`, mirroring table row actions. Omit to disable the menu. |

A nested `children` list replaces `content` for that tab. `defaultActive` is the nested uncontrolled id.

Panel components can call `useAutoTabActive()` to detect whether the enclosing tab is currently active and visible.

For a split layout, set `renderPanels={false}` and drive each `AutoTabPanel` from the same selection state as `AutoTabs`. Panels default to `keepMounted`; `lazy` defers the first mount until activation. Inactive retained panels report `false` from `useAutoTabActive()`, so editors and polling can pause without losing drafts or scroll state. `AutoTabPanel` renders `role="tabpanel"`; give it `id={panelId(tab.id)}` and an `aria-label` so the trigger points at it and assistive tech can name it.

```tsx
<AutoTabs
  aria-label="Open editors"
  items={tabs}
  value={[activeId]}
  renderPanels={false}
  panelId={(id) => `editor-panel-${id}`}
  onChange={([id]) => setActiveId(id)}
/>
{tabs.map((tab) => (
  <AutoTabPanel
    key={tab.id}
    id={`editor-panel-${tab.id}`}
    aria-label={tab.label}
    active={tab.id === activeId}
    lazy
  >
    {editors[tab.id]}
  </AutoTabPanel>
))}
```

When horizontal tabs overflow the container width, smooth scroll buttons appear at both ends. Buttons disable automatically at the boundaries, scrollbars are hidden, and switching the active tab automatically scrolls it into view. Only the non-fixed list itself scrolls: on mount and whenever the list is resized the active tab is positioned instantly, without animating or scrolling the surrounding page. `tabLayout="equal"` replaces this behavior: every tab takes an equal share of the row, long labels truncate, and the scroll buttons never appear.

When `route` is provided, `AutoNavigation` drives the selected tab. Omit `value` when using `route`; if both are supplied, `route` takes precedence and `RAC-TABS-ROUTE-VALUE` is warned in development.

## Dynamic tabs

`useAutoTabsWorkspace` keeps a flat set of pages without a router. Spread `tabsProps` onto `AutoTabs`. `open` adds a page, or activates one that is already open and keeps its draft.

```tsx
import {
  AutoTabs,
  useAutoTabsWorkspace,
} from "@zeroman.yang/react-auto-components";

const pages = {
  home: { title: "Home", render: () => <p>Pinned</p> },
  order: {
    title: "Order",
    render: ({ tab, setState }) => (
      <input
        aria-label="Draft"
        value={typeof tab.state === "string" ? tab.state : ""}
        onChange={(event) => setState(event.target.value)}
      />
    ),
  },
};

export function Orders() {
  const workspace = useAutoTabsWorkspace({
    workspaceId: "orders",
    pages,
    defaultTabs: [{ id: "home", page: "home", pinned: true }],
  });
  return (
    <>
      <button
        type="button"
        disabled={!workspace.ready}
        onClick={() =>
          workspace.open({
            id: "order:1",
            page: "order",
            title: "Order 1",
            params: { orderId: "1" },
          })
        }
      >
        Open order
      </button>
      {workspace.ready && <AutoTabs {...workspace.tabsProps} />}
    </>
  );
}
```

A pinned tab has no close button and stays fixed on the left while ordinary workspace tabs scroll. Closing the active tab selects the next enabled neighbor. `beforeClose` returning `false`, or throwing, cancels the close. A throw from the close button is shown with `config.notify`. Tabs, the selection, `params`, and `state` are restored from `sessionStorage` after mount. Wait for `ready` before calling `open`. `storage: false` keeps the workspace in memory. `"local"` or a storage adapter chooses another store. The key is `${namespace}:tabs:${workspaceId}`.

`tabsProps` sets `lazy` and `keepMounted`, so a panel mounts on its first visit and then stays mounted. The component does not remove a tab by itself. `onClose` asks the workspace to remove it.

## Preconditions

Import `style.css` once (`RAC-CSS-MISSING` in development). `AutoConfigProvider` is optional.

Arrow keys move focus between tab labels without switching panels. Click a label or press Enter/Space to activate it.

## Automatic focus

Tabs only control selection, visibility and mounting. Put [AutoFocus](auto-focus.md) in a panel to declare its editing entry. It works with cached, lazy and nested panels, regardless of whether selection changes by mouse, keyboard or code. No historical editor focus is retained.

```tsx
<AutoTabs items={[
  { id: "editor", label: "Editor", content: (
    <AutoFocus><input aria-label="Name" /></AutoFocus>
  ) },
  { id: "notes", label: "Notes", content: (
    <AutoFocus><textarea aria-label="Notes" /></AutoFocus>
  ) },
]} />
```

Import both `AutoTabs` and `AutoFocus` from the package. The former tab/workspace `restoreFocus`, `focusTarget`, and `autoFocusMode` options have been removed; see [migration](migration.md#automatic-focus).
