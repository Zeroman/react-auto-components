# AutoSelect

**English** | [简体中文](i18n/zh-CN/auto-select.md)

Virtualizing select component with grouped options (`[{ label, value, group }]`), local massive data support, and paginated remote loading with infinite scroll.

```tsx
import { AutoSelect } from "@zeroman.yang/react-auto-components";

const options = [
  { label: "Apple", value: "apple", group: "Fruits" },
  { label: "Carrot", value: "carrot", group: "Vegetables" },
  { label: "Banana", value: "banana", group: "Fruits" },
];

<AutoSelect
  options={options}
  placeholder="Choose food"
  onChange={(value, option) => console.log(value, option)}
/>;
```

In `AutoForm` and `AutoSearch` schemas, use `type: "select"`. It renders this component and takes `options`, `loadOptions`, or both. The field types `auto-select`, `select-v2`, and `virtual-select` are deprecated aliases, removed in the next minor release.

For two filters in a row, reserve space for each label and let the control column shrink. Stack the pairs on narrow screens.

```css
.filters { display: grid; grid-template-columns: repeat(2, max-content minmax(0, 1fr)); gap: 8px; align-items: center; }
@media (max-width: 640px) { .filters { grid-template-columns: max-content minmax(0, 1fr); } }
```

## Behavior and props

| Prop | Behavior |
| --- | --- |
| `type` | `"select"` (default dropdown combobox), `"checkbox"` (inline multi-select group), `"radio"` (inline single-select group), or `"segment"` (segmented pill bar), all sharing the same `options`, grouping, search, and `loadOptions` pipeline. |
| `options` | Local option array (`{ label, value, group?, disabled?, description? }[]`). Grouped options are automatically organized under group headers while preserving first-seen group order. Local options are filtered locally even when `loadOptions` is also provided. |
| `loadOptions` | Async paginated loader `({ search, page, pageSize, offset, signal }) => Promise<{ options, hasMore?, total? }>`. Loads on open (or mount when `loadOnMount` is true), debounces search, aborts stale requests, and fetches the next page on scroll. |
| `value` / `defaultValue` | Passing `value` makes the select controlled, including when its value is `undefined` or `null` (single mode). Omit `value` to use `defaultValue` and internal state. |
| `multiple` | Default `false`. Enables multi-select with removable tags and `maxTagCount` collapsing. |
| `virtual` | Default `true`. Virtualizes the flattened group + option list via `@tanstack/react-virtual` for 10,000+ options. |
| `pageSize` | Default `50`. Number of items requested per page when `loadOptions` is provided. |
| `searchDebounceMs` | Default `250` when `loadOptions` is set, otherwise `0`. |
| `searchable` | Default `true`. Shows a search input inside the dropdown. |
| `clearable` | Default `true`. Shows a clear button when a selection is present. |
| `name` / `disabled` | `name` includes the selection in native form submission. A disabled select cannot be changed and does not submit its values. |
| `selectedOptions` | Pre-resolved option objects for selected values not yet loaded by `loadOptions`. |
| `maxTagCount` | Maximum tags displayed in `multiple` mode before collapsing remaining items into `+N`. |

## Massive data and remote loading

For large local lists, the first nonblank default search caches lowercase labels and group names. Later searches still scan the list. Clearing a local-only search reuses the unfiltered list. Replace the `options` array when changing labels, group names or membership. A custom `filterOption` receives the original search text and bypasses the normalized cache.

Run `pnpm build && node scripts/bench-select.mjs` with Playwright Chromium installed. The benchmark checks grouped Chinese and English results at 10,000 and 100,000 options. It measures the first search separately, then reports median synchronous input and layout times in milliseconds over five rounds. The heap sample covers the entire page after filtering, including the dataset.

- **Local massive datasets**: Pass 50,000+ grouped or flat items to `options`. `AutoSelect` flattens group headers and options into one virtualized list so only visible rows are mounted in the DOM. Build large `options` arrays off the render path (idle callback, worker, or `loadOptions`) — synchronous construction during render/navigation can freeze the page before virtualization helps.
- **Ungrouped options**: Items without `group` still render; they appear before grouped sections and have no group header. Prefer assigning a group (for example `"Other"`) when a header improves scanning.
- **Remote paginated loading**: Pass `loadOptions` to fetch pages on demand. Scrolling near the bottom of the dropdown automatically triggers the next page when `hasMore` is true. Failed requests display an error with a **Retry** button. Prefer `loadOptions` over shipping tens of thousands of local options when data lives on a server.
- **Remote search**: Results from an earlier search are hidden while the new query is pending; server results are not filtered again locally.
- **Label preservation**: Selected options are cached internally (or provided via `selectedOptions` / `resolveLabel`) so trigger labels and tags remain visible even when a remote search changes the loaded option list.
