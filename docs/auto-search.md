# AutoSearch

**English** | [简体中文](i18n/zh-CN/auto-search.md) | [繁體中文](i18n/zh-TW/auto-search.md) | [日本語](i18n/ja/auto-search.md) | [한국어](i18n/ko/auto-search.md) | [Español](i18n/es/auto-search.md) | [Français](i18n/fr/auto-search.md) | [Deutsch](i18n/de/auto-search.md) | [Português (Brasil)](i18n/pt-BR/auto-search.md) | [Русский](i18n/ru/auto-search.md)

Search form. It renders an `AutoForm` and emits both a `QueryNode` and the raw values. Instant edits and submit use the [AutoForm](auto-form.md) field validation rules. Reset restores the default filters without validation.

Field tips use the same mechanism as AutoForm. AutoSearch passes its `tipComponent` to the inner form.

Resolution order is the item/field/column parameter, the owning component parameter, provider component defaults (`config.tabs`, `config.form`, `config.table`, or `config.menu`), shared `AutoConfigProvider.config.tipComponent`, then built-in `DefaultTip`. Custom components receive `{ content, children, placement }` (`AutoTipProps`) and must preserve the trigger events, ref and accessibility props. Tooltips are rendered through internal integration; `DefaultTip` is exported as the built-in floating fallback (uses a portal, supports Escape, and keeps the trigger in place).

## Usage

```tsx
import { AutoSearch } from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";

<AutoSearch
  fields={[
    { name: "name", label: "Name", search: { match: "contains" } },
    {
      name: "period",
      type: "daterange",
      label: "Period",
      search: { match: "between" },
    },
  ]}
  onSearch={(query, values) => load(query, values)}
/>;
```

`period` on the model must be a two-item tuple when `type` is `daterange` or `search.match` is `"between"`.

## Behavior and props

| Prop                        | Behavior                                                                                                                                                                                                                                                                |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fields`                    | Same `Field<T>` contract as AutoForm. Search configuration (`match`, `ignoreCase`, `includeNull`, `searchFields`, `more`) is specified via `search?: SearchConfig`. `more: true` hides the field until "More" is expanded. Hidden fields are left out of the query.     |
| `onSearch(query, values)`   | Required. May return `void` or `Promise<void>`. **Every trigger catches throw/reject: values stay and `error.message` is shown. A failed search never resets the draft.** Errors from older searches are ignored after newer input, reset, or an external value change. |
| `onChange`                  | Fires for edits and for reset, before `onSearch` on an instant search.                                                                                                                                                                                                  |
| `mode`                      | Default `"instant"`: validates every change and searches only when valid; submit also validates, while reset searches defaults directly. Set `"manual"` to search only on submit or reset.                                                                              |
| `value`, `defaultValue`     | Same controlled and reset rules as AutoForm.                                                                                                                                                                                                                            |
| `columns`                   | Default `3`.                                                                                                                                                                                                                                                            |
| `beforeFields`, `afterFields` | React nodes placed before and after the fields in the main grid. Each direct element occupies a grid cell. Manage their values separately. They do not participate in validation, reset or query generation. |
| `moreLayout`                | Default `"inline"`: fields marked `search: { more: true }` expand within the search grid. `"popover"` keeps them out of the grid and shows them in a floating panel attached to the More filters button, with an active-filter count badge and in-panel Search/Reset.   |
| `sortTags`                  | Buttons you own. `onRemove` is not caught.                                                                                                                                                                                                                              |
| `classNames`, `styles`      | Slot-based styling: `classNames?: AutoSearchClassNames` (AutoForm slots plus `panel`, `searchButton`, `resetButton`, `moreButton`) and `styles?: AutoSearchStyles`.                                                                                                     |
| Label props                 | Same as AutoForm. Passed layout wins over the provider.                                                                                                                                                                                                                 |
| `searchLabel`, `resetLabel` | Replace the built-in action labels. Defaults are localized via `config.t`.                                                                                                                                                                                              |

## Query values

For repeated local filtering, use `const test = compileQuery(query)` and `rows.filter(test)`. This builds membership sets once for `in` and `notIn`, preserving `matchesQuery` semantics. Treat the query and its values as immutable and recompile after changes.

| `match`      | Value                                                                                                                                                                                  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| omitted      | `"between"` for `daterange` / `datetimerange`; otherwise `"eq"` (arrays use `"in"`).                                                                                                   |
| `"contains"` | Substring. `ignoreCase: true` folds case.                                                                                                                                              |
| `"between"`  | `[from, to]`. A missing bound (`null`, `undefined`, or `""`) leaves that side open; two missing bounds omit the condition. A scalar warns `RAC-FIELD-BETWEEN` and does not match rows. |
| `ne`, `gt`, `ge`, `lt`, `le` | Not equal, greater, greater or equal, less, less or equal. Exclude nullish rows. |
| `notIn` | Exclude listed values and nullish rows. |
| `isNotNull` | Match defined non-null values regardless of input. |
| `"isNull"`   | Matches null or undefined. The entered value is ignored.                                                                                                                               |
| empty        | `undefined`, `null`, `""`, and empty arrays are omitted, except `"isNull"` and `"isNotNull"`.                                                                                                            |

`includeNull: true` OR-s an `isNull` condition. `searchFields` OR-s the same comparison across those row keys instead of `name`. These options live on `field.search = { match, ignoreCase, includeNull, searchFields, more }`; the former top-level spellings were removed in 0.2.0.

With `moreLayout="popover"`, both forms validate the same outgoing values, including advanced fields while the panel is closed; a closed-panel failure appears by the search actions. Pending uploads in either mounted form block search. `disabled` also applies inside the panel. Collapsed `"inline"` advanced fields are excluded from validation and the query.

Instant validation includes `required` and synchronous/asynchronous `rules` on visible, accessible, enabled fields. Only the latest validated input emits a query. Pending requests are not cancelled automatically; the caller still owns result ordering or cancellation.

Reset clears validation and search errors, restores `defaultValue`, and searches exactly once without validation. This allows clearing filters even when a required field becomes empty. The popover reset restores only advanced fields and preserves main fields; either reset emits one `onChange` and one search in both modes. A reset search failure is displayed with the restored values intact. The generic `serializeRsql(query)` keeps standard RSQL (`=like=` / `=ilike=`, field names matching `/^[\w.]+$/`, open `between` bounds, rejecting malformed `between` values with `RAC-QUERY-BETWEEN`). Ordinary `in` AST arrays keep null/empty-string selections. For `zm_api`, use the isolated `serializeZmApiRsql` dialect described below.

## Generic HTTP, REST, and JSON data sources

All built-in remote adapters share `createHttpDataSource<T>` and the public query capability metadata (`DataSourceCapabilities`, `withDataSourceCapabilities`, `getDataSourceCapabilities`):

- `DataSourceCapabilities` (`{ operators?, logicalOperators?, forbidDateIn?, sort?: "none" | "single" | "multi" }`): declares what filters, logical groups, and sort modes a `DataSource` accepts so `AutoTable` adapts its Settings filter/sort editors, header sorting, and header column filters instead of letting users create unsupported queries. Attach capabilities to custom sources with `withDataSourceCapabilities(source, capabilities)` (non-mutating wrapper) or `createHttpDataSource({ ..., capabilities })`, and inspect them with `getDataSourceCapabilities(source)`.
- `createHttpDataSource<T>({ buildRequest, parseResponse?, parseError?, headers?, signal?, fetch?, mapRow?, capabilities? })`: low-level transport builder. Merges headers (`Accept: application/json` default < `headers` < `request.headers`; `headers` may be a sync/async factory), combines the table `AbortSignal` with optional `signal` and `request.signal`, parses non-2xx responses with `parseError` (default `parseApiProblem`), and validates JSON responses (`RAC-HTTP-RESPONSE` on invalid JSON or shape).
- `createRestDataSource<T>({ url, pagination?, sort?, fieldMap?, allowedFields?, filter?, params?, headers?, signal?, fetch?, response?, parseError?, capabilities? })`: GET REST adapter built on `createHttpDataSource`. Supports `pagination: { pageParam, pageSizeParam, base: 0 | 1 }` (default `page`/`pageSize`, `base: 1`, or `false`), `sort` formats (`"colon"`, `"space"`, `"prefix"`, `"repeat"`, `"pair"`, custom `serialize`, or `false`), `response: { rowsPath, totalPath, mapRow }` dot-path mapping, and optional `filter.operatorSuffix`, `filter.arrayFormat` (`"reject" | "csv" | "repeat"`), and `filter.serialize`. Rejects colliding active built-in parameter names (`pageParam`, `pageSizeParam`, `sort.param`, `sort.orderParam`) immediately at creation time with `RAC-QUERY-UNSUPPORTED` (invalid/empty names throw `RAC-QUERY-FIELD`). Automatically derives `DataSourceCapabilities` from `filter` and `sort` (default REST advertises `operators: ["eq"]`, `logicalOperators: ["and"]`, `sort: "multi"`; `sort: false` advertises `"none"`; `sort: { format: "pair" }` advertises `"single"`; `filter.serialize` leaves operators/groups unrestricted unless `capabilities` overrides them). Conditions flat GET parameters cannot express unambiguously — multi-branch or empty `or` groups (including nested empty `or`, while empty `and` groups stay valid), duplicate parameter keys, collisions with static/reserved params, unconfigured operators, `null` comparisons, `ignoreCase: true`, empty `in`/`notIn`, `sort: false` with active sort, or multi-sort with `format: "pair"` — throw `RAC-QUERY-UNSUPPORTED` with a Fix line instead of silently relaxing.
- Call `source.explain(query)` on a REST source to check a complete `TableQuery` before submission. It returns `{ supported: true }` or `{ supported: false, error }` with the first `RacError`. Preflight skips header factories and fetch and cannot verify server behavior. Custom serializers run during preflight, so keep them pure. Other exceptions propagate.
- `createJsonDataSource<T>({ url, method?, buildBody?, pageBase?, fieldMap?, allowedFields?, body?, params?, headers?, signal?, fetch?, response?, parseError?, capabilities? })`: JSON POST adapter (default `POST`, `Content-Type: application/json` unless overridden) that sends the full `{ pageIndex, pageSize, sort, filter }` AST including nested `and`/`or` groups, `in`/`notIn`, `between`, `isNull`/`isNotNull`, and explicit `null` values without flattening or relaxing conditions. Normalizes the query tree before `JSON.stringify` without mutating caller input: `undefined` entries (and sparse-array holes) in `in`/`notIn` are stripped instead of turning into `null`, explicit `null` values are preserved, `undefined` scalar conditions and fully-open `between` ranges are omitted, single-sided open `between` bounds (`""`/`undefined`/`null`) normalize to `null`, malformed `between` shapes throw `RAC-QUERY-BETWEEN`, and non-finite numbers (`NaN`/`Infinity`), invalid `Date`s, or non-scalar values throw `RAC-QUERY-VALUE`.

```ts
import {
  createRestDataSource,
  createJsonDataSource,
} from "@zeroman.yang/react-auto-components";

const restUsers = createRestDataSource<User>({
  url: "/api/users",
  pagination: { pageParam: "page", pageSizeParam: "limit", base: 0 },
  sort: { param: "sort", format: "prefix" },
  fieldMap: { userName: "user_name" },
  response: { rowsPath: "data.items", totalPath: "meta.total" },
});

const searchOrders = createJsonDataSource<Order>({
  url: "/api/orders/search",
  fieldMap: { customer: "customer_name" },
  response: { rowsPath: "data.rows", totalPath: "data.total" },
});
```

## RSQL serialization and zm_api

`serializeRsql(query)` stays a generic RSQL serializer (`=like=` / `=ilike=`, `/^[\w.]+$/` identifiers). The `zm_api` dialect is isolated in `serializeZmApiRsql(query, options?)` (over `==`, `!=`, `=gt=`, `=ge=`, `=lt=`, `=le=`, `=in=`, and `=out=`). It does not send HTTP itself. Pass field metadata when the form widget's JavaScript value type does not match the server column type (for example, a float widget emits string text):

The `zm_api` adapter is a separate entry, `@zeroman.yang/react-auto-components/zm-api`. Importing it from the main entry still works, but that is deprecated and removed in the next minor release.

```ts
import {
  serializeZmApiRsql,
  createZmApiDataSource,
} from "@zeroman.yang/react-auto-components/zm-api";

const rsql = serializeZmApiRsql(query, {
  fieldMap: { keyword: "name" },              // frontend field -> server column
  fieldTypes: { keyword: "string", id: "integer" },
  allowedFields: ["name", "id"],              // server column names
});
```

| Operator / option | Serialized RSQL and behavior |
| ----------------- | ---------------------------- |
| `eq`, `ne` | `field==value` / `field!=value`. `0` and `false` are never treated as empty. Negative numbers are quoted (`id!="-5"`) because bare `-5` fails zm_api. `null` emits `==null` / `!=null`; a direct `eq` value `""` emits `field==""`. `undefined` is omitted. |
| `contains` | `field=="%text%"`; with `ignoreCase: true`, `field=="~text~"` (server ILIKE). Only for string columns. `zm_api` triggers LIKE/ILIKE from `%`/`~` inside quoted `==`/`!=` values, not from `=like=`/`=ilike=`. |
| `in`, `notIn` | `field=in=(...)` / `field=out=(...)` with element types serialized per item (or per `fieldTypes`). Empty arrays return `""` (omitted). Null items are never sent inside `IN`; `in` with `[null, "a"]` becomes `(field=in=("a"),field==null)` and `notIn` combines `=out=` with `!=null`. |
| `gt`, `ge`, `lt`, `le` | `field=gt=value` etc. `null` and `""` bounds are omitted. |
| `between` | Two-item `[from, to]`; a null/`""` side leaves that side open, a fully open range returns `""`, and a malformed shape throws `RAC-QUERY-BETWEEN`. Both sides use inclusive `ge`/`le`; for a calendar `daterange` over a datetime column, prefer an explicit half-open `ge`/`lt` pair ending at the next day's start. |
| `isNull`, `isNotNull` | `field==null` and `field!=null`; input value is ignored. |
| `fieldMap`, `fieldTypes`, `allowedFields` | `fieldMap` maps query keys to server column names; `allowedFields` (server names after mapping) rejects unknown/virtual/unqueryable fields with `RAC-QUERY-FIELD`. `fieldTypes` supports `"string"`, `"integer"`, `"number"`, `"boolean"`, `"date"`, and `"datetime"` and throws `RAC-QUERY-VALUE` for invalid values (including `Date` passed for `"string"`, `"integer"`, `"number"`, or `"boolean"`, and non-existent calendar dates/times such as non-leap `"2026-02-29"` or `"1900-02-29"` while accepting leap dates such as `"2024-02-29"` and `"2000-02-29"`). |
| Field identifiers | Serialized server names must match `/^[A-Za-z][A-Za-z0-9_]*$/` (no dots or leading digits). `zm_api` normalizes camelCase to snake_case and resolves its built-in auto-field aliases, but dotted relation paths are not supported. |

Important server caveats:

- `zm_api` treats any `%` or `~` inside a quoted string as a LIKE/ILIKE marker, and bare negative scalars are not accepted — keep negative numbers serialized by `serializeZmApiRsql` rather than hand-concatenating them.
- In `zm_api`, `%` takes precedence over `~` inside `==`/`!=`, so `contains` with `ignoreCase: true` on text that already contains `%` runs case-sensitive `LIKE` against literal `~`. `zm_api`'s `rsql_format_str` also rewrites substrings such as `<`, `>`, `>=`, `<=`, ` = `, ` like `, ` notLike `, ` in `, and ` notIn ` even inside quoted string literals.
- In current `zm_api`, `to_datetime`/`to_date` runs on the whole value list before `in`/`out` handling, turning date/datetime `IN` arrays into `[NULL]`. `serializeZmApiRsql` rejects non-null `in`/`notIn` items for `fieldTypes` `"date"` / `"datetime"` (and untyped `Date` items) with `RAC-QUERY-VALUE`. In `AutoTable`, this `in`/`notIn` restriction (hiding `in`/`notIn` in `FilterEditor` and using single-select `eq` in `ColumnFilter`) applies **only** when using `createZmApiDataSource`; local `data` tables, `createRestDataSource`, `createJsonDataSource`, and custom sources keep full date/datetime `in`/`notIn` support.
- `zm_api` rejects/corrupts mixed `in`/`notIn` lists containing unquoted booleans alongside quoted values (its `ast.literal_eval` fallback splits on `,` and keeps outer quotes), so `serializeZmApiRsql` throws `RAC-QUERY-VALUE` unless `fieldTypes` normalizes the list homogeneously.
- Empty `in`/`notIn` arrays serialize to `""` (omitted, matching all rows on the server), whereas local `matchesQuery` returns `false` for `in: []` and excludes `null` for `notIn: []`.
- `ignoreCase` is applied locally for comparisons in `matchesQuery`, but `zm_api` only selects ILIKE via `~` patterns; `serializeZmApiRsql` uses `ignoreCase` for `contains`.
- For form-draft UIs, `compactQuery(query)` removes empty `""`/`undefined` conditions before serializing. `AutoTable` calls this on settings OK (for both FilterEditor drafts and the Advanced JSON editor).

### Ready-made `zm_api` data source

`createZmApiDataSource(options)` is built on `createHttpDataSource` and returns an `AutoTable` `dataSource` for `auto_curd` endpoints:

```tsx
import { createZmApiDataSource } from "@zeroman.yang/react-auto-components/zm-api";

const loadUsers = createZmApiDataSource<User>({
  url: "/users/page", // or mode: "list" with url: "/users"
  fieldMap: { keyword: "name" },
  fieldTypes: { keyword: "string", age: "integer" },
  allowedFields: ["name", "age", "created_at"],
});

// <AutoTable dataSource={loadUsers} ... />
```

It sends `GET` with `URLSearchParams` (so quotes and `%` are URL-encoded exactly once — let the client decode the query parameter), preserving `#hash` fragments and merging existing query parameters before applying `params` and built-ins. It explicitly deletes stale `rsql` and `sort` when empty (and removes `limit` in page mode or `page_num`/`page_size` in list mode) so base-URL or static `params` values never linger. It sends `page_num` (1-based from `pageIndex`) and `page_size` in page mode, or `limit` in list mode (use `mode: "list"` with `pagination={false}` because `zm_api` list endpoints have no `page_num`/`offset`/`total`). It sends `sort` separately (`created_at desc` items joined by `;`, mapped through `fieldMap` — prefer explicit mappings to exact server `snake_case` names because `zm_api` uses `get_lower_case_name` for RSQL and `camel_to_underline` for `sort`). Extra static `params`, custom `fetch`, static or async `headers`, `signal`, `parseError`, and `mapRow` are supported.

Non-2xx responses are read with `parseApiProblem(response)` by default and rejected as `ApiProblemError` (`status`, `errorCode`, `requestId`, `detail`, `retryable`, and `message` containing `request_id`). `AutoTable` and `AutoSearch` catch failures and display their message. An error with `invalidQuery: true` means the server rejected the filter or sort. `AutoTable` then shows `detail` plus `request_id` and offers **Clear filters** (also clearing sort) instead of an ineffective Retry button; it never matches `detail` wording. `createZmApiDataSource` marks `invalid_rsql` responses this way. If you write a custom transport, throw `await parseApiProblem(response)` on non-2xx responses and set `invalidQuery: true` on the errors that mean a rejected query, for example `new ApiProblemError({ status, detail, invalidQuery: true })`. Errors with `errorCode: "invalid_rsql"` still count as marked, which is deprecated and removed in the next minor release. Error messages use `error.message` / problem `detail` plus `request_id` for plain problem objects.

## Preconditions

Import `style.css` once (`RAC-CSS-MISSING` in development). `AutoConfigProvider` is optional and only supplies layout, translation, and access.
