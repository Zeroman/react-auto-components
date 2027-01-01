# Changelog

**English** | [简体中文](i18n/zh-CN/CHANGELOG.md) | [繁體中文](i18n/zh-TW/CHANGELOG.md) | [日本語](i18n/ja/CHANGELOG.md) | [한국어](i18n/ko/CHANGELOG.md) | [Español](i18n/es/CHANGELOG.md) | [Français](i18n/fr/CHANGELOG.md) | [Deutsch](i18n/de/CHANGELOG.md) | [Português (Brasil)](i18n/pt-BR/CHANGELOG.md) | [Русский](i18n/ru/CHANGELOG.md)

## 0.12.0 - 2027-01-01

- Breaking: the library now styles only the buttons it renders and buttons with the `auto-primary` class. Buttons you pass in through `headerExtra`, `actions`, `toolbar`, `batchActions`, `extraActions`, `footer`, `render`, `children` or dialog `content` keep your own styles, so utility-class hosts such as Tailwind CSS no longer get restyled borders, padding and hover states. Add `className="auto-primary"` to a host button that should keep the primary look.
- Add the `@zeroman.yang/react-auto-components/layer.css` entry for Tailwind CSS 4. It loads `style.css` into the `rac` cascade layer: declare `@layer theme, base, rac, components, utilities;`, then `@import "tailwindcss"` and `@import "@zeroman.yang/react-auto-components/layer.css"`, and remove the JS `style.css` import. `!important` rules in that layer, such as the table header background, still beat Tailwind's `!` utilities because `!important` resolves in reverse layer order; prefer the `--auto-*` variables for overrides.
- `AutoTable` adds `columnSizing="content"`. It measures the rendered headers and cells, keeps every column at least as wide as its unbreakable content, shares the remaining space and scrolls horizontally when the content does not fit. Saved manual widths apply first, then column `width`, then the measurement. Set `nowrap: true` on amounts and identifiers and `minWidth` for a lower bound. Virtual tables measure mounted rows only, so widths can change while you scroll.
- `AutoTable` adds `onRowClick(row, event)`. It ignores clicks on links, buttons, form controls, labels, nested tables, editable regions, ARIA buttons, links and checkboxes, elements marked `data-rac-no-row-click`, events that were already default-prevented, and rows kept from a previous data source. Keep an explicit link or button for keyboard users.
- `AutoTable` adds `scrollRef` for the scrolling container (a callback ref may return a cleanup), `recordCount` to replace or hide the record count when `pagination={false}`, and `classNames`/`styles` slots `root`, `toolbar`, `scroll`, `header`, `row` and `cell`. Set `--auto-table-header-bg` and `--auto-table-cell-padding` to restyle the header and cell spacing. A column with `sortable: false` now renders a static heading instead of a disabled sort button.
- `config.table.toolbarActions` sets provider defaults such as `{ json: false }`. A table's object overrides individual keys, a table's `true` or `false` replaces every built-in button, and only a table can add `extra`. Omitted keys now inherit the provider setting instead of always showing the button.
- Fix `AutoTable` with `selection={false}` forcing its first column to 44px. Only selection cells keep that width.
- `AutoForm` and `AutoSearch` accept `beforeFields` and `afterFields`, and `AutoTable` `searchLayout` accepts them too: React nodes before and after the fields in the main grid. Each direct element occupies a grid cell. They sit outside validation, reset and query generation.
- `AutoChat` adds `loadOlderThreshold`. Pass a pixel distance to request history when the reader scrolls within it of the top, once per entry into that zone. Requests are ignored while a load is pending or after a failure (retry with the history button), and never fire while the content is shorter than the viewport. `AutoChat` also adds `classNames`/`styles` slots `root`, `header`, `history`, `message`, `body`, `composer` and `footer`.
- `AutoTabs` adds `classNames`/`styles` slots `root`, `heading`, `list`, `tab` and `panel`. `AutoDialog` options add `root`, `header`, `body` and `footer`; a custom footer already sits in a padded, end-aligned wrapper, so give your inner container `width: 100%` to spread actions across it.
- `AutoSelect` writes `data-multiple` and `data-selected-count` on its root for host tooling.
- DevTools: `rac components --page <pageId>` lists standalone `AutoSelect` controls with their name, multiple mode, selection count and up to 50 visible selected labels. Collapsed tags count toward the total and selects inside forms stay with the form. `rac table <tableRef> layout --page <pageId>` reports the first rendered row ID and the header, cell and content rectangle of every column in viewport CSS pixels, with overflow flags. Empty tables have no content rectangles.

## 0.11.0 - 2027-01-01

- Primary button labels use `--auto-on-accent`, so they are dark on the dark theme's accent. `--auto-primary-text` still overrides it. If you set your own `--auto-accent`, set a matching `--auto-on-accent`. Hovered primary buttons now keep an accent fill instead of the muted one. The search filter count and the `AutoSelect` option check mark use the same token.
- The table loading bar follows `--auto-accent`, the date picker's **OK** button is styled as a primary button, and native checkboxes and radios inside library components follow the accent.
- `--auto-radius` now reaches buttons, inputs, selects and textareas. Their radius is derived from it (2px less at the default size, 4px less when small, equal when large), so the default look is unchanged. If you already override `--auto-radius`, these controls now change with it.
- `data-auto-theme="light"` now works on any element inside a dark page, including on a dark OS. Before, only `<html>` could opt out of the OS dark theme.
- Library surfaces set `color-scheme` under dark and forced light themes, so native checkboxes, select menus and scrollbars match. If you build a dark palette on top of `data-auto-theme="light"`, also set `--auto-color-scheme: dark`.
- The column drag grip uses `--auto-secondary` instead of a fixed gray, so it follows the dark theme. `--auto-muted-fg` still overrides it.
- Popovers, tips, context menus and dialogs now follow `data-auto-theme` set on a subtree, as select menus and date panels already did. Dialogs opened through `useAutoDialog()` take the theme at the position of `AutoDialogProvider`.
- Select menus and date panels no longer copy a theme set on `<html>` or `<body>`. They inherit it, so your `:root` token overrides now apply to them.
- Fix the `AutoDatePicker` calendar inside `AutoDialog` and native `<dialog>` elements. It was mounted on `<body>`, where a modal dialog blocks pointer events and takes focus back, so clicks passed through the calendar to the dialog or backdrop underneath. It now mounts inside the surrounding dialog.
- Fix stacked overlay dismissal so pressing **Escape** closes only the most recently opened popup (`AutoSelect`, `AutoDatePicker` calendar, `Popover`, `AutoTip`) before closing the surrounding `AutoDialog`, and ignores **Escape** while an IME composition is active (including `keyCode === 229`).
- Add the `@zeroman.yang/react-auto-components/zm-api` entry for `createZmApiDataSource`, `serializeZmApiRsql` and their types. Exporting them from the main entry is deprecated and removed in the next minor release.
- Any data source can now ask for **Clear filters** instead of Retry by rejecting with an error that has `invalidQuery: true`. `ApiProblemError` accepts it, `apiProblemMeta` returns it, and `createZmApiDataSource` sets it on `invalid_rsql` responses. Treating the error code `invalid_rsql` as that marker is deprecated and removed in the next minor release.
- `{ type: "select", loadOptions }` now compiles without `options`, and `Option` accepts `description`. Two type-level cases tighten: after narrowing on `type === "select"`, `options` may be `undefined`; and a computed `type` that mixes `"select"` with a type that has no `options` (for example `cond ? "select" : "switch"`) no longer compiles when `options` is passed. See [the integration guide](migration.md#select-typing-changes-after-0100).
- Deprecate the field types `auto-select`, `select-v2` and `virtual-select` in favour of `select`. They keep working, `analyzeFields` and development warnings report `RAC-FIELD-DEPRECATED`, and they are removed in the next minor release.
- Deprecate the `AutoTable` `toolbar` prop in favour of `actions`. It is removed in the next minor release.
- Add `analyzeFields(fields, options?)`, which checks field schemas in Node or the browser without mounting them, for example in CI. It adds the diagnostic codes `RAC-FIELD-BOUNDS`, `RAC-FIELD-COMPONENT` and `RAC-FIELD-SEARCH-TARGET`. See [AutoForm](auto-form.md#check-field-schemas-before-mounting).
- `AutoForm` can skip rendering unchanged built-in controls while you edit. Keep field definitions and layout objects stable, and replace them instead of mutating them when the configuration changes. Custom renderers, registered widgets, actions and dynamic option functions still receive updated values.
- Fix late completions removing newer drafts. `AutoForm` now keeps the draft of edits made while `onSubmit` is pending. `AutoForm` and `AutoDialog` only remove a stored draft that nothing else has replaced since they wrote or read it, such as a second tab.
- `AutoSelect` caches lowercase labels and group names on the first search of a local list with 1,024 or more options. Pass a new `options` array when labels, group names or membership change, because changing a large array in place is not picked up. A custom `filterOption` bypasses the cache.
- `AutoChat` shows the earlier-history load error below the scroll area, outside the anchored messages, and describes the **Load earlier messages** button with it for retry.
- Breaking: remove the `AutoTabs` `extra` prop, deprecated since 0.5.2. Use `actions`.
- Add `createAsyncDataSource`, which filters, sorts and pages flat in-memory rows in batches and stops when the query changes. Add `compileQuery` for repeated local filtering.
- REST sources check the whole query before `AutoTable` applies a filter, sort or embedded search. A conflicting query leaves the current one in place.
- A remote export with a changing total, an unexpected page length or a repeated row key stops with `RAC-TABLE-EXPORT-PAGE` and downloads no partial file.
- Local tables sort in a stable order: numbers, booleans and dates numerically, then text in natural order, then empty and invalid values.
- Fix `AutoTable` state across data source changes: dialogs close, actions on rows kept from the previous source are disabled, and late results from cancelled requests are ignored. Query keys now distinguish `-0` from `0`.
- Fix `AutoChat` losing a draft retyped while the same text was sending, and losing scroll movement made just before a render. Numeric and string `conversationKey` values are distinct. A failed earlier send is announced with `labels.previousSendError`.
- DevTools adds `rac table <tableRef> state`, which reports column capabilities and the query shape without row data or filter values.

## 0.10.0 - 2026-12-25

- Add `createHttpDataSource`, `createRestDataSource`, `createJsonDataSource`, and `createZmApiDataSource` adapters along with `ApiProblemError`, `parseApiProblem`, and `apiProblemMeta`. `createHttpDataSource` unifies header merging (static or async factories), `AbortSignal` composition, problem JSON error handling, and response validation (`RAC-HTTP-RESPONSE`).
- Add `DataSourceCapabilities`, `withDataSourceCapabilities`, and `getDataSourceCapabilities` so `AutoTable` adapts its Settings filter/sort editors, header sort controls, and header `ColumnFilter` dynamically to match what each data source supports.
- `createRestDataSource` encodes GET pagination, sort formats (`colon`, `space`, `prefix`, `repeat`, `pair`, custom, or `false`), dot-path response mapping, and strict flat filters with creation-time collision checks (`RAC-QUERY-UNSUPPORTED` / `RAC-QUERY-FIELD`). `createJsonDataSource` POSTs a normalized full `QueryNode` AST (stripping `undefined` array items, preserving explicit `null`, normalizing open `between` bounds, and rejecting non-finite numbers or invalid `Date`s with `RAC-QUERY-VALUE`).
- Isolate the `zm_api` RSQL dialect in `serializeZmApiRsql` (keeping generic `serializeRsql` unchanged): supports `fieldMap`, `fieldTypes`, `allowedFields`, plain-decimal formatting for scientific-notation numbers, quoted negative numbers, local `date`/`datetime` formatting with real Gregorian calendar validation, `\x00` escaping, explicit `null` handling in `in`/`notIn`, own-property lookups, and scoped `date`/`datetime` `in`/`notIn` rejection.
- Add `compactQuery`, `RAC-QUERY-VALUE`, `RAC-QUERY-UNSUPPORTED`, and `RAC-HTTP-RESPONSE`. `AutoTable` excludes `filterable: false` columns from settings filters and persisted filter reconciliation, preserves `Date` and `undefined` in `useTableData`, handles `invalid_rsql` with `detail` + `request_id` and a **Clear filters** action (resetting embedded `AutoSearch` without premature duplicate requests), and keeps raw text drafts in `FilterEditor` so `in`, `between`, and decimal numbers can be typed smoothly.
- Keep `errorMessage` compatible with plain problem objects (`detail`/`message`, `request_id`/`requestId`) and skip empty strings.
- CI/E2E: split long-running guided demo and bridge specs for parallel workers and allow 6 minutes for npm registry propagation before failing the release step.

## 0.9.2 - 2026-12-25

- `AutoDialog` adds `closeOnBackdrop`, `closeOnEscape`, and `preventDataLoss`. `beforeClose` and `onClose` now receive a `CloseContext` whose `cause` distinguishes `submit`, `cancel`, `close-button`, `escape`, `backdrop`, and `programmatic`, and whose `dirty` reports whether the internal form differs from its opening values.
- `AutoForm` adds `draftKey`, `draftVersion`, and `draftStorage` to restore unsaved edits after a remount. Only edits that differ from the current clean values (opening value, reset or submit target, or a value pushed by a controlled owner) are stored, a controlled form reports a restored draft once through `onChange` so `value` catches up, and changing `draftKey` without a remount warns `RAC-FORM-DRAFT-KEY`.
- `AutoTable` adds `selection`, `resizableColumns`, and `persistence` for display-only tables: selection cells and the batch bar, resize handles, and storage access can each be turned off while the remaining interactions keep working.
- The `AutoTable` settings dialog previews layout edits live on the table behind it; **Reset tab** restores only the active preset of the current tab, the preset editor stays collapsed behind **Manage presets**, density is a segmented control, the filter editor edits a flat condition list (nested groups through the JSON editor only), and the dialog is draggable with a fixed height so the preview stays visible. `handle.reset()` now keeps column `hidden` / `pin` defaults.
- `[data-size]` styles no longer reach internal controls: toolbar tool buttons, row actions, pagination, select options and tab scroll buttons keep their authored sizes across size and density combinations, overlays and popovers expose `--auto-control-height`, and left-positioned form labels align with the first control row when a field shows an error or a textarea.
- `AutoTabs` adds `aria-label`, per-tab `title` and `closeLabel`, `onTabDoubleClick`, and `renderPanels={false}` with the new `AutoTabPanel` and `panelId` for split layouts that render panels outside the tab bar.
- `AutoTabs` `fixed` keeps a tab in a stable group on the left of a scrolling tab bar while the remaining tabs scroll independently.
- Form controls share one height per size, toolbar labels align with compact native selects in `auto-actions` and pagination, and the `auto-actions` label gap is `8px` so focus outlines are not clipped.

## 0.9.1 - 2026-12-18

- Add `ne`, `gt`, `ge`, `lt`, `le`, `notIn`, and `isNotNull` to `MatchOperator` / `QueryNode` with RSQL serialization and `AutoTable` `FilterEditor` support.
- Expand `AutoSelect` dropdown menu width to fit option labels (including virtualized lists) instead of clipping at narrow triggers, and add `title` tooltips on string options.
- Add semantic `components`, `describe`, `set-field`, `patch`, `search`, and `table` commands to `@zeroman.yang/react-auto-components-devtools`, plus a toolbar warmup indicator while waiting for the first screenshot frame.

## 0.9.0 - 2026-12-11

- Add `AutoSelect` with grouped options, virtualization, debounced remote search, infinite scroll, and inline `checkbox`, `radio`, and `segment` (single and multiple) modes.
- Add `AutoSwitch` (`role="switch"`) with controlled/uncontrolled state, `loading`, `size`, and optional `checkedLabel` / `uncheckedLabel`, and use it for `AutoForm` `type: "switch"` fields.
- Add `AutoDatePicker` with lazy-mounted calendar popover, month/year switching, `range`, `showTime`, `shortcuts`, `min`/`max`/`disabledDate`, and `AutoForm` integration (`date`, `datetime`, `daterange`, `datetimerange`).
- Make `AutoSelect` the default renderer for `type: "select"` fields in `AutoForm` and `AutoSearch`.
- Align `AutoForm` left-positioned labels with checkboxes, radios, switches, inline choice groups, multi-select `segment` clear buttons, and horizontal `cascader` level selects.

## 0.8.0 - 2026-12-09

- Add a DevTools page toolbar for screenshot authorization and preview, page inspection and console output. `rac shot` can fall back to an authorized, verified current-tab capture when no Playwright connection is available.

## 0.7.0 - 2026-11-27

- `AutoTabs` keeps the active tab inside the list on mount and whenever the list is resized, not only after a switch. The list positions itself instantly (a user-driven tab switch still animates), and only the list scrolls, so a tab bar below the fold no longer drags the page or an outer scroll container into view.
- `AutoMenu` fades the top and bottom edges of the root list while entries remain in that direction. The cue re-measures after groups expand or collapse, not only when the list box resizes or scrolls, so a fixed-height sidebar no longer keeps a stale fade after a group collapses.
- `AutoChat` shows **Back to latest** in a bar below the history instead of a floating button. Assistant, tool and error bubbles size to their content, capped at `72ch` or 82% of the row (users 82%, system messages 64ch), so long replies wrap at a readable measure on wide layouts.
- `AutoTable` footers are no longer sticky inside the scroll container; `tfoot td` draws a top border instead.

## 0.6.2 - 2026-11-27

- Declarations now resolve under `moduleResolution: "node16"`/`"nodenext"` (the TypeScript 7 `tsc --init` default): relative imports in `dist/*.d.ts` carry explicit `.js` and `/index.js` extensions, so star re-exports such as `AutoForm` and `AutoTable` resolve again and named re-exports such as `DefaultTip` no longer silently fall back to `any` (#1).
- `pnpm build` now type-checks the emitted declarations under NodeNext (`pnpm check:dist-types`), so an incompatible specifier fails the build instead of shipping.

## 0.6.1 - 2026-11-26

- AutoTable's built-in edit dialog no longer persists a draft: cancel discards the edits and reopening shows the current row, while add dialogs still resume their draft.
- Registry lookups (`config.fields`, `columns`, `rowActions`, `sources`, `tabsSources`) and the `rac` CLI now use own-property checks, so keys inherited from `Object.prototype` such as `constructor` no longer crash a form or count as registrations and commands.
- `process.env.NODE_ENV` is read once behind a `typeof process` guard, so the ESM build no longer throws where no bundler defines it.
- Copy actions (JSON view, copyable cells) report an unavailable Clipboard API instead of throwing on plain-HTTP origins.
- FilterEditor keeps non-numeric text on number columns as a string instead of letting `NaN` reach the query and RSQL.
- Uncontrolled AutoForm passes live values to the dev checks, and `warnFields` prefers the live value over `defaultValue`.
- `[data-size]` typography is scoped to `.auto-root`, `.auto-overlay` and `.auto-popover`, so host pages' own shells are no longer affected.
- Add `examples/stress-demo` with Playwright coverage for edge cases the product demo does not exercise: large forms, 100k-row virtual tables, streaming chat, stacked dialogs, deep menus, rapid tab/focus toggles and instant search bursts.

## 0.6.0 - 2026-11-05

- DevTools CLI automatically uses the only live server with a ready page; the response keeps its `serverId` and adds a `note` about the automatic choice. Additive behavior change: `--server` is only required when several servers have connected pages.
- When no live server has a ready page, a single `RAC-PAGE-NONE` lists every server's ready/offline counts and the common causes: pages opened through a reverse proxy or unified entry are cross-origin and cannot register, a plain `npm run dev` keeps the bridge off, and closed tabs or pages silent for 60 seconds count as offline.
- `RAC-SERVER-SELECTION` now lists only live servers, ready first, each with `ready`/`offline` counts and a `pages` summary plus a `next` command hint; no tokens or connection IDs are exposed. `rac pages` aggregates every discovered server without `--server`, while `rac health` still requires `--server` when several are live.
- The CLI deletes discovery files of dead processes (and entries whose port refuses connections) before enumerating servers, so crashed servers no longer pile up as permanent multi-server noise. Bridge authentication, token handling and no-auto-retry mutation semantics are unchanged.
- Consumers (for example agent repositories) must upgrade `@zeroman.yang/react-auto-components` and `@zeroman.yang/react-auto-components-devtools` to the same exact version (0.6.0); the two packages are released and validated together.

## 0.5.6 - 2026-10-16

- Make the server-dialog cancellation test control its mock timer so slow browser actionability checks cannot race the save.
- Add controlled AutoForm and AutoSearch live examples with previews, JSON state and visible search results.
- Add optional server-driven RAC demonstrations: Start/Stop controls, interaction lock, highlighted guidance, about three seconds to read each hint before an action, and at least three seconds to observe its result.
- Pin each demonstration to one page connection; stop on cancellation, route changes or disconnection without replaying mutations. Ordinary development, builds and preview keep the bridge disabled.


- Controlled `AutoTable` queries now exclusively own page, sort, and filter: saved presets never override them, and header/settings actions only propose through `onQueryChange` until the parent accepts.
- `AutoTabs` keeps a stable error source per missing `tabsSources` key, so registering the key later recovers without remounting.
- Hash/browser history adapters isolate subscriber exceptions (matching memory history) and match `basePath` by percent-encoded path segments.
- Declarative `AutoDialog` treats `draftKey` as record identity while open: switching keys remounts fresh, the same key keeps edits, and a stale in-flight submit cannot close the successor dialog.
- `pnpm test` and `pnpm test:coverage` build the DevTools package first so dist-based integration tests always run against fresh assets.

## 0.5.4 - 2026-10-16

- Fix empty and open date ranges, required range validation, search popover validation/reset/disabled behavior, and controlled uploads.
- Preserve form defaults and opaque file identity; improve field focus, range labels and styling slots.
- Synchronize table selection callbacks/cache, reset search drafts, respect effective column pinning, and keep empty numeric filters empty.
- Notify navigation when enclosing panels activate; keep popovers inside modal dialogs and support local UI IDs outside secure contexts.
- Keep DevTools connected after large results, cancel only the disconnected poll, preserve error details, and improve inspection ownership/actions.
- Use Babel 7 for React Compiler compatibility, require the full browser matrix before publishing, and verify both packed package identities and versions.

## 0.5.3 - 2026-10-15

- Add the optional `@zeroman.yang/react-auto-components-devtools` package for Vite projects: opt-in agent access, page discovery, semantic inspection, explicit single-page commands and exact-page screenshots through managed/CDP-connected browsers.
- `AutoNavigationProvider` exposes development-only navigation discovery without application globals. Production builds and preview keep the control bridge disabled.
- Protect bridge credentials with local bootstrap loading, loopback/Host/Origin checks and private discovery files; reject stale page references, ambiguous targets and malformed requests.
- Publish and test the component library and DevTools as synchronized packages. Maintain release notes in English and Simplified Chinese while other locales remain frozen.

## 0.5.2 - 2026-10-11

- `AutoTabs` gains `headerExtra`: custom content on the left of the tab bar, before the tab list (top in vertical mode) — back buttons, titles or logos, the mobile bottom-bar pattern.
- Deprecated the `AutoTabs` `extra` prop: it overlaps `actions` (same right-side container, render order only). It will be removed in the next minor release.

## 0.5.1 - 2026-10-10

- `AutoTabs` gains `tabLayout` (`"scroll"` default, `"equal"`): tabs split the row evenly — the mobile bottom-bar layout. Long labels truncate with an ellipsis and keep the full text in a `title` tooltip; the scroll buttons never appear. Horizontal only.
- All interactive library buttons now carry `type="button"`, so toolbars, pagination, row actions and per-tab controls no longer submit an enclosing `<form>`.
- Docs: `tip` on `AutoTabs` and `AutoMenu` items is now documented as opt-in and rare — tooltips can cover neighboring entries and intercept clicks.

## 0.5.0 - 2026-10-10

- Breaking: removed direct arrow-key tab switching. Arrow keys now move focus between tab labels only; switch panels with a click or Enter/Space.
- Added standalone `AutoFocus`: the last registered visible target receives focus when the winner changes. It works independently of tabs and routing, without focus history or keyboard/pointer distinctions. Breaking: removed tab/workspace `restoreFocus`, `focusTarget`, and `autoFocusMode`; declare entries with `AutoFocus` instead.
- Panel components can call `useAutoTabActive()` to sense whether the enclosing tab is currently visible. Nested tabs report correctly when an outer panel hides.
- Base styles extend field styling to `.auto-popover` inputs and refine `:focus-visible` rings on text fields; fields marked `aria-invalid` keep their danger border while focused.

## 0.4.1 - 2026-10-07

- `AutoSearch` gains `moreLayout` (`"inline"` default, `"popover"`): fields marked `search: { more: true }` can collapse into a floating More-filters panel with an active-filter count badge and in-panel Search/Reset. `AutoTable` search defaults to `"popover"`.

## 0.4.0 - 2026-10-07

- `AutoTable` gains `searchInline`: a single-line toolbar where the search fields lead and actions and tools sit right — the title is omitted and the record count lives in the pagination footer. The record count moved out of the toolbar into the pagination bar for every table.
- Breaking: the `AutoTip` component is no longer exported. Tooltips render through internal integration; customize them through `tipComponent` or use the exported `DefaultTip`.

## 0.3.1 - 2026-10-06

- `AutoTable` expanded rows render their detail panels reliably. Row rendering opts out of React Compiler memoization, which cached the mutable TanStack `getIsExpanded()` call and could show an expanded toggle without its detail panel on slower machines.
- `AutoChat` large histories keep the paused viewport anchored on prepend. The message virtualizer opts out of the same memoization, which could settle the prepend anchor a row off under load.

## 0.3.0 - 2026-10-06

- `AutoTable` switches data sources in place. Changing the `dataSource` function or the resolved `source` starts a fresh request without remounting: current rows stay visible under `aria-busy` with a progress bar, `pageIndex` resets to 0, and selection clears. The `dataSource` identity is a reactive signal — wrap it in `useCallback`; an inline function re-requests on every render and dev mode warns once.
- `AutoTable` keeps the caller's initial controlled `query.pageIndex` on mount. Resetting the page to 0 applies only to source changes, never to mounting.
- `AutoTable` reworks the toolbar: Refresh, Settings, Export, and JSON render as compact icon buttons; `toolbarActions.mode` picks `"icon"`, `"text"`, or `"both"`, and `toolbarActions.extra` appends custom tools. Selection moves to a dedicated bar configured by `batchActions` and `renderSelectionBar`. The title row gains `headerExtra` on the left and `actions` on the right.
- `AutoTable` accepts `title` as `ReactNode`, and column headers drag to reorder through `reorderableColumns` (per column `reorderable: false`); the order persists in layout settings.
- `AutoTabs` scrolls horizontal rows that overflow: edge scroll buttons appear, the active tab scrolls into view, and `data-overflow` reflects the state. The new `actions` prop mounts aligned buttons on the right of the tab bar next to `extra`.
- `AutoTabs` opens a per-tab right-click menu through `tabActions`; entries support `icon`, `danger`, `separator`, `disabled`, and `hidden`, mirroring table row actions.

## 0.2.0 - 2026-10-04

- Add `createAutoAccess`. The host owns one access store per browser tab and passes it through `config.access`. State changes refresh consumers, storage namespaces scope by user id, and identity changes remount provider descendants. `hasPerm`, `hasRole`, `hasUser`, and `hasOrg` compose with custom `canAccess` policies.
- Add a dark color scheme. The palette follows `prefers-color-scheme` automatically; set `data-auto-theme="light"` or `"dark"` on any ancestor to force one side.
- Add an `AutoTabs` data interface. Pass `source` as a `({ signal }) => Promise<AutoTab[]>` function or a `config.tabsSources` key instead of local `items`. Loading shows a status line, a rejection shows `error.message` with Retry, an unknown key warns `RAC-TABS-SOURCE`, and loaded items become route children.
- Fix `equal` so arrays no longer compare equal to objects with identical numeric keys.
- Stop the cascader on cyclic option trees and close the virtual select on an outside pointer down.
- Unify `hidden` resolution across menus, routes, and access checks; route children declared as plain strings normalize to `{ id }` entries.
- Remove the deprecated top-level search props (`match`, `ignoreCase`, `includeNull`, `searchFields`, `more`) and the `AutoSearchPanel` alias. Specify them on `field.search` and use `AutoSearch`.
- Remove the deprecated `hashSync` prop on `AutoNavigationProvider`; pass `history={createHashHistory()}`. Remove the deprecated `tip` prop on `tip` and `append` display items; use `content`.
- Document i18n integration in the README: a react-i18next bridge through `config.t`, per-component label overrides, and `Field.lang` keys.

## 0.1.4 - 2026-10-03

- Add `AutoNavigation`. Mounted components register on a path tree. `goto` supports relative paths, access checks, and an abort signal. Committed locations sync through hash, browser, or memory history. `AutoMenu` and `AutoTabs` accept `route` and follow the active child.
- Add `AutoTip` and `DefaultTip`. Field, column, menu, and tab tips float. Display types `tip` and `append` stay inline. The component on the item wins, then the owning component, then `config.form`, `config.table`, `config.tabs`, or `config.menu`, then `config.tipComponent`.
- `AutoSearch` `mode` defaults to `"instant"`. Hidden fields and fields that fail `canAccess` stay on the values object and are omitted from the query. Put search options on `search`; the old top-level `match` props still work.
- `AutoTable` `toolbarActions` shows or hides Refresh, Settings, Export, and JSON. `handle.refresh()` and `handle.export()` stay available. Sort tags appear when two or more columns are sorted.
- Forms accept `classNames` and `styles` slots, a `divider` display item, and `virtual-select`.

## 0.1.3 - 2026-10-02

- Built-in UI text defaults to English, and that same string is the `config.t` key. Pass `t` for other languages. Previous Chinese keys such as `提交` and `刷新` are no longer the defaults.
- The search form is `AutoSearch` (`AutoSearchProps`). `AutoSearchPanel` and `AutoSearchPanelProps` remain as deprecated aliases.
- `Field<T>` is a discriminated union. `select` without `options`, a scalar on `daterange` or `datetimerange`, and `match: "between"` on a scalar are TypeScript errors. `AnyField` and `unsafeField()` remain the escape hatch.
- Developer errors are English `RacError`s with a component, a fix, and a code. See [errors.md](errors.md). Development warnings cover a missing stylesheet, an empty table id, duplicate `rowKey`s, choice fields without options, and between or range values that are not pairs.
- `AutoConfigProvider` accepts JSON registries: `config.fields`, `config.columns`, `config.rowActions`, and `config.sources`. A string key resolves `Field.component`, column `render` / `format` / `sort` / `exportFormat`, `RowAction.action`, and `AutoTable` `source`. A function on the field, column, or action wins. Nested providers merge, and later keys win. Pass exactly one of `data`, `dataSource`, or `source`. An unknown source shows `RAC-TABLE-SOURCE` with retry.
- Add stable `data-testid="rac-*"` hooks for fields, tables, search, forms, and dialogs. They do not follow the translated label.
- Add `useAutoTabsWorkspace` to open, switch, and close dynamic tabs, including pinned tabs and optional session storage. A tab can be `closable`, `lazy`, `disabled`, or `loading`.
- Behavior notes: [AutoForm](auto-form.md), [AutoSearch](auto-search.md), [AutoTable](auto-table.md), [AutoDialog](auto-dialog.md), [AutoTabs](auto-tabs.md), [AutoMenu](auto-menu.md). `llms.txt` at the package root is the entry point for agents.
- A `v*` tag publishes to npm through GitHub Actions trusted publishing. `./run.sh release` bumps the patch version on a clean `main` branch.

## 0.1.2 - 2026-10-01

- Publish `@zeroman.yang/react-auto-components`. The `@zeroman` npm scope belongs to another account.

- Add AutoChat with caller-owned message rendering, streaming follow, history anchoring, an optional composer, and a ten-language demo; no new runtime dependencies.

- The online demo now shows each example's real source code in a View code dialog with file tabs, one-click copy, and GitHub links.
- Schema-driven React 19 components: AutoForm, AutoSearchPanel, AutoTable, AutoDialog, AutoTabs, and AutoMenu.
- Global size and density, form-label layouts, persisted table settings, and optional XLSX export.
- A real tarball consumer project, unit tests, type checks, and Chromium interaction tests.
- MIT license, contribution guide, GitHub CI, issue templates, and npm account setup and publishing instructions.
- English documentation by default, with complete translations and language-switch links.
