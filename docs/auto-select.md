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

## Behavior and props

| Prop | Behavior |
| --- | --- |
| `options` | Local option array (`{ label, value, group?, disabled?, description? }[]`). Grouped options are automatically organized under group headers while preserving first-seen group order. |
| `loadOptions` | Async paginated loader `({ search, page, pageSize, offset, signal }) => Promise<{ options, hasMore?, total? }>`. Loads on open (or mount when `loadOnMount` is true), debounces search, aborts stale requests, and fetches the next page on scroll. |
| `multiple` | Default `false`. Enables multi-select with removable tags and `maxTagCount` collapsing. |
| `virtual` | Default `true`. Virtualizes the flattened group + option list via `@tanstack/react-virtual` for 10,000+ options. |
| `pageSize` | Default `50`. Number of items requested per page when `loadOptions` is provided. |
| `searchDebounceMs` | Default `250` when `loadOptions` is set, otherwise `0`. |
| `searchable` | Default `true`. Shows a search input inside the dropdown. |
| `clearable` | Default `true`. Shows a clear button when a selection is present. |
| `selectedOptions` | Pre-resolved option objects for selected values not yet loaded by `loadOptions`. |
| `maxTagCount` | Maximum tags displayed in `multiple` mode before collapsing remaining items into `+N`. |

## Massive data and remote loading

- **Local massive datasets**: Pass 50,000+ grouped or flat items to `options`. `AutoSelect` flattens group headers and options into one virtualized list so only visible rows are mounted in the DOM.
- **Remote paginated loading**: Pass `loadOptions` to fetch pages on demand. Scrolling near the bottom of the dropdown automatically triggers the next page when `hasMore` is true. Failed requests display an error with a **Retry** button.
- **Label preservation**: Selected options are cached internally (or provided via `selectedOptions` / `resolveLabel`) so trigger labels and tags remain visible even when a remote search changes the loaded option list.
