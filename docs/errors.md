# Error codes

**English** | [简体中文](i18n/zh-CN/errors.md) | [繁體中文](i18n/zh-TW/errors.md) | [日本語](i18n/ja/errors.md) | [한국어](i18n/ko/errors.md) | [Español](i18n/es/errors.md) | [Français](i18n/fr/errors.md) | [Deutsch](i18n/de/errors.md) | [Português (Brasil)](i18n/pt-BR/errors.md) | [Русский](i18n/ru/errors.md)

Developer failures throw `RacError` or call `console.warn` in development. The message is always:

```text
[Component] what is wrong.
Fix: what to change.
Code: RAC-…
Docs: https://github.com/Zeroman/react-auto-components/blob/main/docs/errors.md#rac-…
```

User-visible sentences stay on `config.t`. A `RacError` may carry `userKey`, the English source string the host translates. The console and the exception stay English.

## RAC-FOCUS-TARGET

AutoFocus `target` is an invalid CSS selector. The error is raised during registration or an options update, before scheduling focus resolution.

Fix: pass a valid CSS selector or a DOM ref to AutoFocus `target`.

## RAC-FIELD-OPTIONS

`type` is `select`, `radio`, `checkbox`, `cascader`, or a deprecated select alias, and `options` is missing or an empty array. `select` with `loadOptions` needs no `options`.

Fix: pass `options` as an array or as `(values) => Option[]`. A `select` may pass `loadOptions` instead. `autocomplete` may omit options; it is a text box with optional suggestions.

## RAC-FIELD-RANGE

`type` is `daterange` or `datetimerange`, and the model field or the current value is not a two-item array.

Fix: type the field as `[start, end]` (`Pair`, or `[string, string]`, or `[number, number]` for timestamps). `dateValue` defaults to `"string"` (`YYYY-MM-DD`). `"timestamp"` stores epoch milliseconds. `null` is an open end.

A scalar string or number is a TypeScript error (`RAC-FIELD-RANGE` in the message). An array-typed model compiles; development mode warns when a real value does not have length 2.

## RAC-FIELD-BETWEEN

`match: "between"` is set and the model field or the current value is not `[from, to]`.

Fix: store a two-item tuple. A scalar does not match rows. The same rule is a TypeScript error on `Field<T>`.

## RAC-FIELD-CUSTOM

`type: "custom"` has neither `render` nor `component`.

Fix: pass `render(context)` or `component` set to a key in `AutoConfigProvider` `config.fields`.

## RAC-FIELD-DUPLICATE

Two fields share a `name`. Thrown from `defaults` while the form mounts.

Fix: unique names. `title`, `tip`, `append`, and `button` have no name and are skipped.

## RAC-FIELD-BOUNDS

`analyzeFields` found a numeric minimum above the maximum on a built-in integer, float or percentage field.

Fix: set `min` less than or equal to `max`.

## RAC-FIELD-COMPONENT

`analyzeFields` could not resolve a component to an own function in the supplied `components` registry. An explicit `render` takes precedence.

Fix: correct the key or supply the complete registry including inherited provider registrations.

## RAC-FIELD-SEARCH-TARGET

`analyzeFields` found an empty `search.searchFields` list or a target outside the supplied `searchKeys`.

Fix: provide valid query keys. Omit `searchFields` to target the field name.

## RAC-FIELD-DEPRECATED

A field uses `type: "auto-select"`, `"select-v2"`, or `"virtual-select"`. These are deprecated aliases of `"select"` and are removed in the next minor release. The field still works; `analyzeFields` reports it as a warning.

Fix: use `type: "select"`. It renders the same control and takes the same props.

## RAC-FORM-DRAFT-KEY

`AutoForm` `draftKey` changed while the form stayed mounted. The draft is read once on mount, and the opening key keeps receiving edits. Development warning.

Fix: key the form per record (`key={recordId}`) so each `draftKey` mounts its own form and restores its own draft.

## RAC-CSS-MISSING

Development mode did not find `--auto-text` on `:root`. The stylesheet sets that variable. Without it the page looks unstyled and the DOM does not say why.

Fix: `import "@zeroman.yang/react-auto-components/style.css"` once in the app entry.

## RAC-TABLE-XLSX

`export("xlsx")` ran and `exportXlsx` was not passed.

Fix: `import { exportXlsx } from "@zeroman.yang/react-auto-components/xlsx"` and pass `exportXlsx={exportXlsx}`. The UI still shows the translated "Configure the XLSX export adapter".

## RAC-XLSX-DEP

The xlsx adapter could not load `exceljs`. It is an `optionalDependency`, so a normal install can skip it.

Fix: `pnpm add exceljs`. CSV and JSON do not need it.

## RAC-TABLE-EXPORT-PAGE

Remote export stopped because pagination was inconsistent or a row key was repeated.

Fix: use a positive integer `pageSize`, a stable nonnegative integer `total`, consistent ordering and unique row keys. Return full pages except for the final remainder. The UI shows the translated "Export data is incomplete. Try again."

## RAC-TABLE-ROWID

`rowKey` was missing or repeated on a loaded row. Development warning.

Fix: every row needs a stable unique string. Selection, expansion, and `scrollToRow` use it.

## RAC-TABLE-ID

`AutoTable` `id` is empty, so settings would be stored at `${namespace}:table:`. Development warning.

Fix: pass a stable id per table.

## RAC-COLUMN-COMPONENT

A column `component` is not in `config.columns`. Development warning. The cell keeps the default format.

Fix: add that key to `AutoConfigProvider` `config.columns`, or set `render`, `format`, or `sort` on the column. A function on the column wins over the registry.

## RAC-ROW-ACTION

A row action has neither `onClick` nor a known `action` key. The status shows this message when the item is chosen.

Fix: pass `onClick`, or `action` set to a key in `config.rowActions`. `onClick` wins when both are set.

## RAC-TABLE-SOURCE

`AutoTable` `source` is not in `config.sources`. The table shows this message and a retry button.

Fix: add that key to `config.sources`, or pass `data` / `dataSource` instead. Pass only one of the three.

## RAC-TABLE-FILTER

The settings filter JSON is not a query. The translated "Invalid filter" stays on screen and the previous filter is kept.

Fix: a group is `{ kind: "group", operator: "and" | "or", children }`. A condition is `{ kind: "condition", field, operator, value }` where `field` is a filterable column key. `between` value is `[from, to]`. `in` value is an array.

## RAC-QUERY-BETWEEN

`serializeRsql`, `serializeZmApiRsql`, `createRestDataSource`, or `createJsonDataSource` received a `between` condition whose value is not a two-item array.

Fix: store `[from, to]`; either side may be null for an open range. Clear the value to omit the condition.

## RAC-QUERY-FIELD

`serializeRsql`, `serializeZmApiRsql`, `createZmApiDataSource`, `createRestDataSource`, `createJsonDataSource`, or `AutoTable` refused a field name: unsafe identifier (`/^[\w.]+$/` for generic `serializeRsql`; leading ASCII letter plus letters/digits/underscores with no dots for `zm_api`), empty/whitespace/control characters in REST field or built-in pagination/sort parameter names, a field not in `allowedFields`, or an `AutoTable` filter on a non-filterable column.

Fix: use a valid identifier/parameter name, map the row key with `fieldMap`, add the server field name to `allowedFields`, remove the condition, or set `filterable: true` only for queryable server columns.

## RAC-QUERY-VALUE

`serializeZmApiRsql`, `createRestDataSource`, `createJsonDataSource`, or `AutoTable` settings filter validation rejected an invalid value: non-finite numbers (`NaN`/`Infinity`), invalid `Date`s, non-existent calendar dates/times in `zm_api` (such as non-leap `"2026-02-29"` or `"1900-02-29"`), objects, non-array `in`/`notIn` values, values that do not match `fieldTypes` (including `Date` on non-date/datetime types), commas in CSV array items, `contains` on a non-string typed field, or non-numeric text on a numeric filter column. `AutoTable` keeps the settings dialog open and shows the error.

Fix: pass finite values matching the field type. Use `isNull`/`isNotNull` for SQL NULL, omit empty selections instead of sending empty strings or `in=()`, and enter numbers on numeric columns.

## RAC-QUERY-UNSUPPORTED

`createRestDataSource` or `AutoTable` settings validation refused a query or configuration construct that the target source cannot express unambiguously: duplicate/colliding built-in REST pagination/sort/pair `orderParam` names (checked at creation time), multi-branch or empty `or` groups (including nested empty `or`, while empty `and` stays valid), duplicate parameter keys, collisions with static URL/params or reserved pagination/sort keys, unconfigured or disallowed operators, `null` comparisons, `ignoreCase: true`, empty `in`/`notIn`, sorting when `sort: false` / `sort: "none"`, or multiple sorts with `format: "pair"` / `sort: "single"`.

Fix: give active pagination/sort parameters distinct names, configure the matching option (`filter.operatorSuffix`, `filter.arrayFormat`, `filter.serialize`, `sort.format`, `fieldMap`, or `capabilities`), simplify the query, or switch to `createJsonDataSource` to POST the full query AST.

## RAC-HTTP-RESPONSE

`createHttpDataSource` (or a REST/JSON/zm_api adapter built on it) received non-JSON text, a missing/invalid `rowsPath` or `totalPath`, an unsafe path segment, or an invalid `{ rows, total }` result from `parseResponse`.

Fix: return valid JSON matching `{ rows, total }` / `{ items, total }` / an array, align `response.rowsPath` and `response.totalPath`, or provide a custom `parseResponse`.

## RAC-DIALOG-PROVIDER

`useAutoDialog()` ran outside `AutoDialogProvider`.

Fix: wrap that tree in `<AutoDialogProvider>`. `AutoConfigProvider` does not provide dialogs and is optional. The declarative `<AutoDialog open>` does not use this hook.

## RAC-TABS-ROUTE-VALUE

Both `route` and `value` were supplied to `AutoTabs`.

Fix: omit `value` when using `route`-driven navigation; `AutoNavigation` owns the active tab selection.

## RAC-TABS-SOURCE

`AutoTabs` `source` is not in `config.tabsSources`. The tabs show this message and a retry button.

Fix: add that key to `config.tabsSources`, or pass local `items` or a function. Pass only one of `items` and `source`.

## RAC-SERVER-NONE

No matching live development server was discovered.

Fix: Enable the Vite plugin with RAC_AGENT=1 and run the CLI in the project root.

## RAC-SERVER-SELECTION

Several live development servers are available.

The payload lists only live servers, ready-page count first, each with `serverId`, `url`, `root`, `ready`, `offline` and a `pages` summary; `next.command` names the follow-up. When exactly one live server has a ready page, commands select it automatically and this error is not returned.

Fix: Pass --server <serverId> from the discovery result. Run rac pages (without --server) to see every server's page list.

## RAC-PAGE-NONE

No development page is connected.

With several live servers the CLI reports this once across all of them: the message lists each server's ready/offline counts and URL instead of trying servers one by one. Common causes: the page was opened through a reverse proxy or unified entry (cross-origin, so it cannot register), the server runs without RAC_AGENT=1, or the tab was closed or silent for 60 seconds.

Fix: Open the app at the server's own localhost URL or run rac open, with --server <serverId> when several are live.

## RAC-PAGE-SELECTION

Several pages are connected.

Fix: Run rac inspect and pass --page <pageId> on every command.

## RAC-PAGE-DISCONNECTED

The selected page is disconnected or reloading.

Fix: Inspect pages and explicitly choose a ready page; do not automatically retry mutations.

## RAC-PAGE-REF

The element reference is missing or stale.

Fix: Run rac inspect on the selected page and use a current ref.

## RAC-PAGE-ACTION

The requested element action is unavailable.

Fix: Use a supported action on a visible, enabled and editable target as appropriate.

## RAC-PAGE-NAVIGATION

The page has no unique RAC navigation provider.

Fix: Mount one AutoNavigationProvider or use visible controls.

## RAC-DEVTOOLS-AUTH

The request is not an authenticated local bridge request.

Fix: Use the current project discovery credentials from localhost with a matching origin.

## RAC-DEVTOOLS-INPUT

The request arguments, JSON or route are invalid.

Fix: Run rac help --json and correct the documented parameters.

## RAC-DEVTOOLS-EVAL

JavaScript evaluation is disabled.

Fix: Explicitly set allowEval: true in the development plugin if required.

## RAC-DEVTOOLS-TIMEOUT

The command or visibility wait timed out; a delivered action may have executed.

Fix: Inspect the selected page before retrying and wait for the relevant state.

## RAC-DEVTOOLS-BROWSER

The managed browser or browser connection could not be prepared.

Fix: Install Playwright and Chromium; use headless mode without a display and check the configured endpoint.

## RAC-DEVTOOLS-SCREENSHOT

The selected page cannot provide the requested screenshot, or screen-sharing authorization failed.

Fix: Authorize sharing of the current tab in its DevTools toolbar, or use a managed page or browserEndpoint. Full-page captures require Playwright; never substitute another page.

## RAC-DEVTOOLS-RESULT

The command result exceeded 524288 UTF-8 bytes (512 KiB). The action already ran, but its output was not delivered. The page remains connected.

Fix: narrow the command output (fewer elements or a smaller eval return) and inspect again. Do not blindly repeat a mutation.

A result that cannot be serialized as JSON (for example a cycle or BigInt) uses the same code and also keeps the page connected. Return JSON-compatible data; serialization runs once so transport retries do not repeat getters or `toJSON`.

## RAC-DEVTOOLS-COMMAND

A page command failed.

Fix: Inspect the page and correct the command before retrying.
