# AutoTable

**English** | [简体中文](i18n/zh-CN/auto-table.md) | [繁體中文](i18n/zh-TW/auto-table.md) | [日本語](i18n/ja/auto-table.md) | [한국어](i18n/ko/auto-table.md) | [Español](i18n/es/auto-table.md) | [Français](i18n/fr/auto-table.md) | [Deutsch](i18n/de/auto-table.md) | [Português (Brasil)](i18n/pt-BR/auto-table.md) | [Русский](i18n/ru/auto-table.md)

Table with local or remote rows, sort, filter, selection, optional virtualization, and CRUD dialogs. Search fields follow [AutoSearch](auto-search.md). Add and edit dialogs follow [AutoDialog](auto-dialog.md) and [AutoForm](auto-form.md).

Pass exactly one of `data`, `dataSource`, or `source`. Combining them is a type error.

Columns accept `tip: ReactNode`, shown through a help button beside the header. The table passes `tipComponent` to column tips, search fields and its add/edit dialog; `searchLayout.tipComponent` can override search help. `searchLayout.moreLayout` picks how More-filters fields appear — the table defaults to `"popover"`. Within the table, the fallback is table prop → `config.table.tipComponent` → global `config.tipComponent` → `DefaultTip`; nested search/edit forms do not fall back to `config.form.tipComponent`. Standalone AutoSearch/AutoDialog continue to use form defaults.

Resolution order is the item/field/column parameter, the owning component parameter, provider component defaults (`config.tabs`, `config.form`, `config.table`, or `config.menu`), shared `AutoConfigProvider.config.tipComponent`, then built-in `DefaultTip`. Custom components receive `{ content, children, placement }` (`AutoTipProps`) and must preserve the trigger events, ref and accessibility props. Tooltips are rendered through internal integration; `DefaultTip` is exported as the built-in floating fallback (uses a portal, supports Escape, and keeps the trigger in place).

## Usage

```tsx
import { AutoTable } from "@zeroman.yang/react-auto-components";
import { exportXlsx } from "@zeroman.yang/react-auto-components/xlsx";
import "@zeroman.yang/react-auto-components/style.css";

<AutoTable
  id="orders"
  rowKey="id"
  title="Orders"
  headerExtra={<span className="auto-muted">Realtime sync</span>}
  data={rows}
  columns={[{ key: "id", label: "Id" }]}
  actions={<button type="button">Import</button>}
  batchActions={(selected) => (
    <button type="button" onClick={() => archive(selected)}>
      Archive ({selected.length})
    </button>
  )}
  onAdd={(values) => createOrder(values)}
  onDelete={(selected) => deleteOrders(selected)}
  exportXlsx={exportXlsx}
/>;
```

Sort tags appear only for multi-column sorting (two or more active sort fields) and share the title row by default (`sortTagsLayout="inline"`). Set `sortTagsLayout="separate"` to display them on a separate row below the toolbar. With zero or one sort field, neither layout reserves space for tags; sorted column headers show a highlighted direction indicator.

Local tables sort raw values. In ascending order, numbers, booleans (`false` as 0 and `true` as 1) and `Date` objects (milliseconds) sort numerically, followed by text, then `null`, `NaN` and invalid dates. Text uses English natural ordering, ignoring case but respecting accents, so `item2` precedes `item10`. Date strings remain text. Ties use subsequent sort columns and finally input order. Override the comparison with the column’s `sort(a, b)`. Remote tables preserve server order.

`exportXlsx` is imported from `@zeroman.yang/react-auto-components/xlsx`, not the main entry. `exceljs` is an optional dependency (`RAC-XLSX-DEP` if it is missing).

## JSON-driven table (zero function props)

Use this as the integration template for a service that returns JSON: the host registers executable behavior once; the table description contains only JSON. The endpoint below is an example host API, not a built-in library endpoint.

Save this description as `orders.table.json`:

```json
{
  "id": "orders",
  "rowKey": "id",
  "source": "orders.list",
  "pageSize": 10,
  "columns": [
    { "key": "id", "label": "Id" },
    { "key": "customer", "label": "Customer" },
    { "key": "paid", "label": "Paid", "component": "paid-label" }
  ],
  "searchFields": [
    {
      "name": "customer",
      "label": "Customer",
      "type": "input",
      "search": { "match": "contains" }
    }
  ],
  "rowActions": [
    { "id": "inspect", "label": "Inspect order", "action": "orders.inspect" }
  ]
}
```

Register the keys in the React host, then pass the description unchanged:

```tsx
import {
  AutoConfigProvider,
  AutoTable,
  type AutoServices,
  type AutoTableProps,
} from "@zeroman.yang/react-auto-components";
import descriptionJson from "./orders.table.json";
import "@zeroman.yang/react-auto-components/style.css";

type Order = { id: string; customer: string; paid: boolean };
const description = descriptionJson as AutoTableProps<Order>;

const config = {
  namespace: "orders-app",
  sources: {
    "orders.list": async (query, { signal }) => {
      const response = await fetch("/api/orders/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(query),
        signal,
      });
      if (!response.ok)
        throw new Error(`Load orders failed: ${response.status}`);
      return (await response.json()) as { rows: Order[]; total: number };
    },
  },
  columns: {
    "paid-label": { format: (value) => (value ? "Paid" : "Unpaid") },
  },
  rowActions: {
    "orders.inspect": (row) => {
      window.alert(`Order ${(row as Order).id}`);
    },
  },
} satisfies Partial<AutoServices>;

export default function OrdersPage() {
  return (
    <AutoConfigProvider config={config}>
      <AutoTable<Order> {...description} />
    </AutoConfigProvider>
  );
}
```

The host endpoint receives `{ pageIndex, pageSize, sort, filter }` (`pageIndex` is zero-based; `filter` is the [query AST](auto-search.md)). It must apply filtering and sorting before paging and return, for example, `{ "rows": [{ "id": "o-1", "customer": "Ada", "paid": true }], "total": 1 }`. `total` is the full filtered count. Searching or paging calls the registered source again; a rejected request appears in the table with retry. Right-click a row to choose **Inspect order**.

All functions stay in `config`; no function is passed in the table description. `source`, column `component`, and row `action` name host registrations. Custom form/search widgets can likewise use `Field.component` with `config.fields`. These registries do not replace the built-in CRUD callbacks (`onAdd`, `onEdit`, `onDelete`); use registered row actions for custom workflows. Type assertions above describe the agreed data contract, not runtime validation: validate externally supplied descriptions and responses at the host boundary.

For isolated renders during AI/browser verification, see the [deterministic testing recipe](../llms.txt#deterministic-testing).

## Behavior and props

| Prop                            | Behavior                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                            | Required. Settings key is `${namespace}:table:${id}`. An empty id warns `RAC-TABLE-ID`.                                                                                                                                                                                                                                                                          |
| `rowKey`                        | Field name or `(row) => string`. Must be unique on the loaded rows. Missing or duplicate ids warn `RAC-TABLE-ROWID`. Selection, expansion, and `scrollToRow` use it.                                                                                                                                                                                             |
| `data`                          | Local rows. Filtering and paging happen in the browser.                                                                                                                                                                                                                                                                                                          |
| `dataSource(query, { signal })` | Remote page. **Reject: the message is shown. Ordinary errors include a Retry button; an error with `invalidQuery: true` shows `detail` and `request_id` with a "Clear filters" button instead of blind retry (`error_code: "invalid_rsql"` still counts, deprecated). Abort is ignored.** Return `{ rows, total }` where `total` is the full filtered count.                                                                                                                                                                                                          |
| `columns`                       | Omit to use the first row's keys, skipping `_auto_*`. Column `type` formats values; it is not a form widget. Column `formField?: Partial<Field<T>>                                                                                                                                                                                                               | false` customizes or skips the derived form field in add/edit dialogs. |
| `pageSize`                      | Default `10`. `pagination` default `true`.                                                                                                                                                                                                                                                                                                                       |
| `height`                        | Default `440` pixels. `"auto"` fills a parent that already has a height.                                                                                                                                                                                                                                                                                         |
| `virtual`                       | Optional. Measures rows with TanStack Virtual.                                                                                                                                                                                                                                                                                                                   |
| `query`, `onQueryChange`        | Controlled query: when `query` is set it exclusively owns page, sort, and filter — saved presets never override it. Header clicks and settings applies call `onQueryChange` with a proposed query; the table renders only the accepted update. Omit to keep page, sort, and filter inside the table (sort and filter also follow saved presets).                                     |
| `searchFields`                  | Renders `AutoSearch`. Its `onSearch` updates the table filter. The record count lives in the pagination footer.                                                                                                                                                                                                                                                  |
| `searchInline`                  | Default `false`. `true` renders a single-line toolbar: the search fields lead, actions and tools sit right, and the title is omitted (the record count stays in the pagination footer). `false` keeps the search panel on its own row above the toolbar, next to the title.                                                                                      |
| `formFields`                    | Schema for the add/edit dialog. If omitted, fields are inferred from `columns`. Column `formField: false` excludes the column; `formField: { ... }` overrides field properties (e.g. `type`, `options`, `rules`). Columns with `options` become `select`, `date`/`datetime`/`percentage`/`progress` map to matching field types, and `number` becomes `integer`. |
| `onAdd`, `onEdit`, `onDelete`   | Called from the dialog after validation. **Reject or throw: the dialog stays open and shows `error.message`. Rows do not change unless your handler already changed them.**                                                                                                                                                                                      |
| `rowActions`                    | Context menu actions on row right-click. **`onClick` rejection is caught and shown in the status line for about 2.5s.** The row stays. `action` is a `config.rowActions` key used when `onClick` is omitted. Neither one warns `RAC-ROW-ACTION` and the status shows the message. Items support `icon`, `danger`, `separator`, `disabled`, and `hidden`.         |
| `component` on a column         | Key in `config.columns` for `render`, `format`, `sort`, and `exportFormat`. A function on the column wins. An unknown key warns `RAC-COLUMN-COMPONENT` and the cell uses the default format.                                                                                                                                                                     |
| `source`                        | Key in `config.sources`. Pass exactly one of `data`, `dataSource`, or `source`. An unknown key warns `RAC-TABLE-SOURCE` and the table shows that message with retry.                                                                                                                                                                                             |
| `exportXlsx`                    | Required only for xlsx. Missing adapter throws `RAC-TABLE-XLSX` and the status shows the translated adapter sentence. CSV and JSON are built in.                                                                                                                                                                                                                 |
| `versions`                      | Bump a layout, sort, filter, or export version to drop that saved preset.                                                                                                                                                                                                                                                                                        |
| `summaryValues`                 | Server totals for the filtered result, keyed by column.                                                                                                                                                                                                                                                                                                          |
| `actions`                       | Primary or custom business actions rendered in the right header toolbar before system tools. The older `toolbar` prop renders in the same place; it is deprecated and removed in the next minor release.                                                                                                                                                                                                                                                                     |
| `batchActions`                  | `(selectedRows: T[]) => ReactNode`. Custom batch action buttons displayed in the dynamic selection bar when rows are selected. `onDelete` renders `Delete selected` here.                                                                                                                                                                                        |
| `headerExtra`                   | Extra content adjacent to title and record count in the left header toolbar.                                                                                                                                                                                                                                                                                     |
| `reorderableColumns`            | Default `true`. Enable dragging column headers directly to reorder columns. Column `reorderable: false` disables reordering for a specific column. Reordering persists to saved layout settings.                                                                                                                                                                 |
| `selection`                     | Default `true`. Set `false` for display-only tables: selection cells, selection state exposure, and the batch selection bar are omitted; pinned-column offsets adjust automatically. |
| `resizableColumns`              | Default `true`. Set `false` to omit all column resize handles. |
| `persistence`                   | Default `true`. Set `false` to keep layout, sort, and filter interactions in memory without reading or writing `config.storage` or `config.settings`. |
| `toolbarActions`                | Refresh, settings, export, and JSON. Default all shown in compact icon mode (`mode: "icon"`). Set `mode: "text"` or `"both"` to customize button appearance. `false` hides the four buttons. An object hides only the buttons set to `false`. `extra` appends custom tools. `handle.refresh()` and `handle.export()` stay available.                             |

### Data source stability and in-place switching

When switching data sources (`source` or `dataSource` changes), `AutoTable` switches sources **in place** rather than unmounting or recreating the component:

- **Row retention (SWR)**: Previous rows stay visible with an indeterminate loading progress bar and `aria-busy="true"` on the table body to prevent jarring layout shifts or white flashes during in-flight requests.
- **Retained row actions**: While rows belong to a different loader, built-in row selection, select-all, edit, delete and row menus are disabled. They stay disabled after a failed switch until fresh rows arrive. Hosts control buttons in custom cells.
- **Dialogs and permissions**: Switching sources, including replacing a registered loader under the same name, closes add, edit and delete dialogs. Removing the corresponding callback also closes its dialog. Add and edit close when the set of accessible form field names changes. Late completions cannot refresh the successor table or clear its selection. The host still owns writes already dispatched. Use distinct table `id` values for datasets that need separate saved add drafts or settings.
- **Request status**: After a refresh or a return to the same remote source, the table and DevTools wait for the current request. Late results and errors from canceled requests are ignored. Switching to local `data` immediately clears remote loading, errors and retained rows. Switching back to remote starts without the earlier cached rows.
- **Page reset**: `pageIndex` automatically resets to `0` because pagination belongs to the previous request's dataset size.
- **Selection clear**: Row selections from the previous dataset are cleared.
- **Empty state timing**: The table only transitions to the empty state (`props.empty` or "No data") after the new request settles with zero rows.

**Stability contract**: `dataSource` function identity is a reactive signal. If you pass an inline arrow function (`<AutoTable dataSource={(q) => fetch(q)} />`), every parent render will trigger a re-fetch. Always stabilize `dataSource` with `useCallback` or module-level declaration, or pass a static `source="name"` with `AutoConfigProvider`.

**Local data exception**: In local controlled mode (`<AutoTable data={rows} />`), row data is managed entirely in caller state. If caller clears state (`setRows([])`) before fetching, `AutoTable` receives an empty array directly. To benefit from smooth in-place SWR transitions, migrate to `dataSource` or `source`.

### Cooperative local queries

For flat in-memory rows, import `createAsyncDataSource` from the package root. Keep the source stable between renders and replace the input array when records change.

```tsx
const dataSource = useMemo(
  () => createAsyncDataSource(rows, columns),
  [rows, columns],
);
return <AutoTable id="inventory" rowKey="id" columns={columns} dataSource={dataSource} />;
```

The adapter filters before stable multi-column sorting and returns the requested page with the filtered total. Pass the same columns to preserve custom comparators. Work runs on the main thread in batches. Changing the query aborts the old request at a checkpoint. A slow comparator can still delay input. Each source caches one sorted result. For inputs of at least 4,096 rows, sorted queries ending within the first 512 matches can keep just that prefix. The adapter still scans every row for an accurate total. Pages covered by the cache reuse it, even when the page size changes. When paging beyond a cached prefix with at least 65,536 matches, the adapter can grow the sorted portion on demand for requests within the first eighth of the results. It builds a min-heap of source indexes (four bytes per match) and copies the remaining indexes during expansion so cancellation leaves the cache intact. Smaller results and jumps beyond that range use a full sort when the cache cannot serve the page. A direct jump without a cached prefix beyond the first 512 matches also uses a full sort. A new filter can reuse the order if the cached result includes every row. Unsorted requests and filters with object operands such as dates skip result caching. Keep records immutable and comparators deterministic. Recreate the source when records or comparison rules change, including changes to captured values.

Normal `dataSource` rules apply to selection, summaries and export. Use `data` for trees.

### Large local datasets

Run `pnpm build && node scripts/bench-table.mjs` with Playwright Chromium installed.
The benchmark reports median times for filtering and natural sorting of extracted names (five passes), then measures one virtual table mount, a jump to the last row, and retained JS heap after garbage collection. It renders all matches from 10,000 and 100,000 rows. The million-row case filters to 10,000 matches before building the row model. It does not test scrolling through a million matches.

The first selection or row menu lookup builds an index over the entire source, including hidden descendants. The benchmark excludes that interaction. For large interactive datasets, consider server-side filtering and sorting via `dataSource`.

Run `node scripts/bench-sort.mjs` to compare sorting strategies in isolation. Each strategy runs once per size. The script checks the full local order and the first 50 server IDs. It reports elapsed time and the largest gap between 5 ms timer ticks as a responsiveness indicator. The loopback server sorts in memory on its first request and reuses the result on its second. Real network and database costs will differ.

For fixed labels such as `Item 42`, keep the numeric ID when loading data and use `{ key: "name", sort: (a, b) => a.itemNumber - b.itemNumber }` if that ID defines the desired order. The benchmark also tries extracting unsigned 32-bit keys in chunks and transferring them to a Worker. This requires a known label format. Worker sorting is experimental in this script only. AutoTable's local comparator remains synchronous.

## Export and settings

`handle.export(format, scope)` resolves even when the status shows an error; the error is not rethrown. `scope` `"filtered"` on a remote table walks every page. A changing or invalid total, unexpected page length or duplicate row key across the export triggers `RAC-TABLE-EXPORT-PAGE` and does not download a partial file.

Saved layout, sort, filter, and export use `config.storage` (`localStorage` by default) and, when set, `config.settings`. A failed `settings.save` / `load` shows "Could not save settings" and a retry button. The in-memory table keeps working.

While the settings dialog is open, the table behind it previews layout edits live; **OK** saves the draft and **Cancel** discards it. **Reset tab** restores only the active preset of the current tab to its defaults — column `hidden` / `pin` definitions included — and is disabled when nothing differs. Presets are scoped per tab and their editor stays collapsed behind **Manage presets**. Density is a segmented control whose `Default` follows the `density` prop and `config.density`. The filter editor edits a flat condition list; nested groups stay editable through the JSON editor only. Columns with `filterable: false` are excluded from the field picker, JSON key allowlist, and reconciled persisted filters. The dialog is draggable and keeps a fixed height so the preview stays visible.

Invalid filter JSON in the settings dialog shows the translated "Invalid filter", warns `RAC-TABLE-FILTER`, and keeps the previous filter. `between` must be a two-item array. `in` must be an array. Blank inputs (`""`, empty `in` arrays, fully open `between`) in either FilterEditor or the Advanced JSON editor are treated as unset and omitted when OK is pressed. Numeric columns reject non-numeric values on OK with `RAC-QUERY-VALUE` (the dialog stays open), non-filterable fields raise `RAC-QUERY-FIELD`, and the editor does not offer `contains` on numeric/date/datetime columns.

`AutoTable` reads `DataSourceCapabilities` from the active remote source (automatically attached by `createRestDataSource` and `createZmApiDataSource`, or declared on custom sources via `withDataSourceCapabilities` / `createHttpDataSource({ capabilities })`) and updates its UI reactively when `dataSource` or `source` changes:

- **Filter operators & logical groups**: `FilterEditor` restricts its operator picker and Match selector (`and`/`or`) to the source's declared capabilities, disables adding conditions when no operator is available, and rejects incompatible filters (such as `or` groups or unsupported operators after a source switch) on OK with `RAC-QUERY-UNSUPPORTED`. Default REST (`createRestDataSource`) defaults text conditions and header single-select filters to `eq` (clearable via both the clear button and re-clicking the active radio), disables `or`, and unlocks extra operators/checkboxes as `filter.operatorSuffix` or `filter.arrayFormat` are configured.
- **Header filters**: `ColumnFilter` renders multi-select checkboxes (`in`) when `in` is supported, single-select clearable radios (`eq`) when only `eq` is supported (including default REST and `zm_api` date/datetime columns), and hides filter creation when neither is supported.
- **Sorting**: `sort: "none"` (e.g. REST `sort: false`) disables header sort buttons and Settings "Add sort"; `sort: "single"` (e.g. REST `sort: { format: "pair" }`) prevents Shift+click multi-sorting and caps Settings sort rules at 1. Submitting disallowed sort rules in Settings throws `RAC-QUERY-UNSUPPORTED`.
- **REST preflight** checks the complete query before applying settings, header sorts or filters, or embedded searches with built-in REST serialization. Parameter conflicts leave the current query intact, skip settings writes and suppress `onQueryChange`. The settings dialog retains the draft. Other controls show a dismissible table alert. Parent-supplied `query` values remain authoritative. Custom `filter.serialize` or `sort.serialize` disables automatic preflight to avoid duplicate calls. Use `source.explain(query)` explicitly in that case.
- Local `data` tables and `createJsonDataSource` keep full operator, logical-group, and multi-sort capabilities; `createZmApiDataSource` keeps full capabilities except `in`/`notIn` on `date`/`datetime` columns. To query a literal empty string, build the query programmatically or use a custom filter UI.

For built-in remote adapters, use `createHttpDataSource`, `createRestDataSource` (GET), `createJsonDataSource` (POST full query tree), or `createZmApiDataSource` from `@zeroman.yang/react-auto-components/zm-api` (see [AutoSearch](auto-search.md#generic-http-rest-and-json-data-sources)). For custom transports, throw `await parseApiProblem(response)` on non-2xx responses so the table can display `request_id`, and set `invalidQuery: true` on the error when the server rejects the filter or sort so the table offers "Clear filters".

`handle.reset()` clears sort, filter, selection and the search form, and puts the layout back on the column defaults, including column `hidden` and `pin`. `handle.refresh()` re-runs `dataSource`. `handle.scrollToRow(id)` does nothing when that id is not loaded.

The table root is `data-testid="rac-table-{id}"`. Inside it: `rac-add`, `rac-delete-selected`, `rac-refresh`, `rac-settings`, `rac-export`, `rac-edit-{rowId}`, `rac-delete-{rowId}`. The ids do not follow the UI language. See [llms.txt](../llms.txt).

## Preconditions

Import `style.css` once. Set `AutoConfigProvider` `namespace` when more than one app on the same origin persists tables; the default namespace is `"auto"`. `AutoDialogProvider` is not required for the built-in add/edit dialogs; those use the declarative dialog. It is required only for `useAutoDialog()`.
