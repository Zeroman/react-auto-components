# React Auto Components DevTools

Optional development tooling for agents working on projects built with React Auto Components. Install the matching component and DevTools versions. The first release supports Vite projects; it does not inject browser control into production builds or preview servers.

## Install and enable

```sh
pnpm add -D @zeroman.yang/react-auto-components-devtools
```

```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { reactAutoComponentsDevtools } from "@zeroman.yang/react-auto-components-devtools/vite";

export default defineConfig({
  plugins: [react(), reactAutoComponentsDevtools()],
});
```

Start with `RAC_AGENT=1 pnpm dev`. Without that environment variable the bridge is disabled. Alternatively set `enabled: true` in the plugin options for an explicitly dedicated agent configuration. Plugin options are server-side; never put session tokens in public environment variables.

The plugin injects the page client and writes a private discovery file under `.rac/servers/` in the Vite root. Add `.rac/` to `.gitignore`. The CLI searches the current directory and its ancestors; `--discovery-dir <path>` selects another discovery directory. The repository's root demo writes discovery to the repository root. No hard-coded development port is assumed. Only loopback clients and same-origin browser requests are accepted, including when the application itself is served on a LAN address.

## Multiple servers and automatic selection

Several dev servers can be live at once — a resident one plus an isolated acceptance run on the same Vite root, for example. The CLI probes every discovered server and counts ready pages across all of them before running a command:

- Exactly one server has a ready page: every command uses that server automatically. The response keeps its `serverId` and adds a `note` explaining the automatic choice, so no `--server` is needed for the first call. Pass `--server <serverId>` to pin a server explicitly.
- No server has a ready page: a single `RAC-PAGE-NONE` error lists every live server with its `ready`/`offline` page counts and URL, together with the common causes: the page was opened through a reverse proxy or unified entry (cross-origin, so it cannot register), the server was started without `RAC_AGENT=1` (a plain `npm run dev` keeps the bridge off), or the tab was closed or silent for 60 seconds. There is no per-server trial and error.
- Several servers have ready pages: `RAC-SERVER-SELECTION` lists only live servers, ready count first. Each entry carries `serverId`, `url`, `root`, `ready`, `offline` and a `pages` summary (`pageId`, `title`, `url`, `status`), and `next.command` names the follow-up. Credentials and connection IDs are never included.

`rac pages` without `--server` aggregates every discovered server, including servers without pages and unreachable ones (marked `unreachable`); with `--server` it keeps the single-server output. `rac health` reports one server's capabilities and still requires `--server` while several are live. An explicit `--server` never drifts to another server, and `--page` is always resolved within the selected server. Pages opened through a reverse proxy or unified entry cannot register with the bridge (cross-origin): open development pages at the server's own localhost URL.

The CLI deletes discovery files whose process is gone — or whose port no longer accepts connections — before enumerating servers, so crashed servers do not pile up as permanent multi-server noise. Cleanup only touches files this tool wrote and never affects a running server.

## Agent entry point

Add this to your project's agent instructions:

> Use `pnpm exec rac inspect` to discover development pages. If multiple pages are listed, choose the intended page by title and URL. Pass its `--page` ID on every subsequent command. Use refs returned by inspect; never guess selectors. Run `pnpm exec rac help --json` for the command contract. Do not switch pages implicitly after a disconnect.

```sh
pnpm exec rac inspect
pnpm exec rac inspect --page <pageId>
pnpm exec rac click <ref> --page <pageId>
pnpm exec rac fill <ref> "new value" --page <pageId>
pnpm exec rac wait <ref> --page <pageId> --timeout 5000
pnpm exec rac goto table:local --page <pageId>
pnpm exec rac console --page <pageId>
```

Commands return JSON. An unselected inspection with multiple pages returns `selection_required` and the page list. Other commands refuse an ambiguous target. Every command addresses exactly one page, and its result includes that page ID. Opening another page never changes the target. Reload retains the page ID but replaces the connection; duplicated pages receive distinct IDs. A closed or expired page is reported offline. Commands interrupted by reload or timeout are not automatically retried: a click or submission may already have executed.

Inspection returns visible interactive elements, their accessible labels, supported actions, and component groups based on RAC's DOM semantics. Refs refer to elements in that inspection and expire after the next inspection or page reload. `fill` follows native input/change events so controlled React inputs update. `submit` uses the form's normal validation and submission; `validate` reports native HTML validity, not completion of asynchronous application validation. `wait` waits for a currently referenced element to become visible. Re-inspect to discover newly created elements. Custom widgets can be explored through their visible controls.

`AutoNavigationProvider` supplies navigation automatically in development. No application global is needed. Pages without the provider still support DOM commands; navigation commands report the missing capability. Multiple navigation providers are reported as ambiguous rather than choosing one. A successful interaction means the action executed; it does not promise all resulting data requests finished. Inspect again or wait for the relevant visible state.

## Check multiple widths

```sh
pnpm exec rac responsive --page <pageId>
```

Use the ID of a managed page created by `rac open`. The command resizes that page at its original height to 320, 375, 414, 768, 1024, 1280 and 1440 CSS pixels. It samples layout after two animation frames at each width. `data.samples` contains the measurements, including suspected obstructions without actionable refs.

When adjacent samples differ on horizontal overflow, `data.boundaries` reports a pair of widths one pixel apart found by binary search. This can miss issues between samples with equal outcomes or additional transitions in one interval. The command attempts to restore the original viewport even on failure. Resize handlers may still change application state. Re-inspect before interacting. Use `rac layout` for unmanaged pages.

## Check viewport layout

```sh
pnpm exec rac layout --page <pageId>
```

Run this read-only check at each viewport size you want to test. It does not scroll, resize or click. `data.viewport` reports the current size and `data.overflowX` measures excess document width in CSS pixels. A wide table inside its own scroll container need not cause page overflow.

`data.checked` counts sampled controls. `data.blocked` lists suspected obstructions with a fresh `ref`, sampled rectangle (`box`) and element at the center (`centerHit`). The check tries the center and four inset points within the visible part of each eligible control. It skips disabled controls, offscreen content and controls with `pointer-events: none`. A modal may intentionally block the page behind it. Sampling cannot prove that a click will succeed. The command replaces previous refs and omits text and input values.

## Audit visible forms

```sh
pnpm exec rac audit --page <pageId>
```

The read-only command checks visible AutoForm instances and AutoSearch main forms on the selected page. Each search counts once. `data.checked` counts forms with diagnostics support. `data.unavailable` lists components that could not be checked. Check both before treating zero errors as a clean result.

`data.errors` and `data.warnings` count issues. `data.diagnostics` lists errors first, then warnings, without input values. The audit refreshes refs. Use an issue’s `component.ref` with `describe` before the next inspection.

## Read one component

After selecting a page, list visible components, describe the target, then inspect its controls only when values or actions are needed.

```sh
pnpm exec rac components --page <pageId>
pnpm exec rac describe <id-or-ref> --page <pageId>
pnpm exec rac inspect --component <id-or-ref> --page <pageId>
```

Use the returned `id` (DOM id or test id such as `rac-table-orders`) when unique. Otherwise pass the latest `ref`. Each successful components, describe or inspect call replaces previous refs, including toolbar inspection. Missing or ambiguous targets fail. Pin the server too when needed.

- `components` returns `data.components` with type, name, optional id and ref.
- `describe` returns `data` with visible field keys, types, required flags, labels, native input bounds when present and immediate child components. Tables include visible column keys, declared string row key when available, loading state, rendered row count and enabled built-in add, edit, delete, bulk delete or refresh controls. Neither command reads field values. Labels are visible UI text and can contain business information.

For a development AutoForm or the main form of AutoSearch, `describe` also returns `data.diagnostics`. Each issue includes a code, severity, field name, zero-based index among fields passing visibility and access checks, problem and fix. Analysis uses the current values and registered widgets without returning input values. It cannot infer allowed query keys. An empty array means no issues were found in this scope. An absent property means diagnostics are unavailable.
- Scoped `inspect` returns the usual top-level elements and current values. The 300-control limit applies after selecting the nearest owning component. Inspect a nested search separately using its child ref from describe. Table controls can include `rowId`.

These are snapshots of rendered UI. Virtualized rows, hidden fields and server-side permissions cannot be inferred. A visible control does not guarantee a successful write. `state` still reports navigation.

## Edit by field key and check search progress

Use a fresh component ref from components, describe or inspect. The example assumes a manual AutoSearch with a name field. Apply only when intended, then verify the results before resetting.

```sh
pnpm exec rac components --page <pageId>
pnpm exec rac set-field <searchRef> name Atlas --page <pageId>
pnpm exec rac search <searchRef> state --page <pageId>
pnpm exec rac search <searchRef> apply --page <pageId>
pnpm exec rac search <searchRef> reset --page <pageId>
```

`set-field` accepts an AutoForm or AutoSearch ref and one visible field key. It uses the same events and DOM values as fill, including true/false switches and native select option values. Use individual control refs for composite widgets. Hidden, ambiguous, disabled or stale targets fail. The command does not submit a form. Instant search can run on change.

`search state` preserves refs and returns mode, a visible draft QueryNode, partial, phase, revision and visible alerts. The draft omits inaccessible fields. A partial draft omits participating fields such as closed popovers, custom renderers or object values. Phase starts idle. Edits can mark draft. Search validation and callback execution use pending, then resolved or failed. Revision is a change counter, not a row version. Manual form validation can block submission before the counter changes. Check alerts. Resolved covers only the search callback. Verify table loading and results separately.

Apply and reset click the regular controls once. An executed response confirms dispatch only. Never replay a timed-out command automatically.

## Operate a rendered table

Use current refs and the exact row ID, including case. Use the new dialog ref and child AutoForm ref returned by describe together.

```sh
pnpm exec rac components --page <pageId>
pnpm exec rac table <tableRef> state --page <pageId>
pnpm exec rac table <tableRef> explain '{"sort":[{"id":"name","desc":false}]}' --page <pageId>
pnpm exec rac table <tableRef> rows --page <pageId>
pnpm exec rac table <tableRef> get <rowId> --page <pageId>
pnpm exec rac table <tableRef> edit <rowId> --page <pageId>
pnpm exec rac components --page <pageId>
pnpm exec rac describe <dialogRef> --page <pageId>
pnpm exec rac set-field <childFormRef> name Nebula --page <pageId>
pnpm exec rac table <newDialogRef> save --page <pageId>
```

- `state` preserves refs and reports loading, pagination, source, controlled mode, visible columns with filter operators, logical and sort capabilities, automatic preflight, active sorts and the filter tree shape. It omits row data, filter values and hidden or inaccessible fields. Columns, sort entries and filter nodes are each capped at 300, with filter depth limited to 32. `partial` flags omitted query entries or truncation. While a table preflight alert is visible, `rejectionCode` describes the rejected proposal. The active query is unchanged. Inspect settings drafts separately.
- `explain` checks a standalone JSON object containing `filter` (QueryNode), `sort`, or both. Omitted entries default to empty. Use visible columns, up to 300 filter nodes and 300 sort entries. Supply complete conditions because the check rejects blanks that settings would discard. On success, `checked: "settings"` covers table rules and `"rest"` additionally covers built-in REST serialization. On rejection read `supported: false`, `code` and `fix`. This preserves refs and table state, skips custom serializers and sends no data request. It cannot verify server behavior. Use non-sensitive sample values because shells may retain command history.
- `apply <JSON-object>` checks the same proposal as `explain` and submits it once. Use only when authorized to replace the query. It replaces both filter and sort, clears omitted entries and resets to page zero with the current page size. Uncontrolled tables use normal settings persistence. Controlled parents decide whether to accept. Partial inspection, open table dialogs and controlled tables without a change callback return `blocked`. Invalid candidates return `supported: false`.
- `verify <receipt>` reads the latest submission without replaying it. Use the receipt from `apply` after `proposed` or a callback failure (`unknown`). Never retry the mutation automatically. A mismatched query returns `not-applied` (the parent may still be deciding). Invalidated receipts return `stale`. Matching queries report `loading`, `error` or `ready`. Repeat verification as needed. A ready result includes pagination and total and confirms current data availability only. Check persistence and actual row contents separately.
- `rows` reports loadState, zero-based pageIndex, pageSize, total and up to 300 rendered row IDs. `get` returns rendered cell text by column key (up to 1,000 characters per cell). Merged cells can be absent. `found: false` only describes this rendered window. Filter, paginate or scroll first. `refresh` clicks the table refresh control.
- `add`, `edit <rowId>` and `delete <rowId>` open the normal dialog. Inspect it again. Match its table.tableId, operation and rowId before continuing. Use `table <dialogRef> cancel` to dismiss. For an authorized single deletion only, use `table <dialogRef> confirm-delete <sameRowId>`. Save cannot confirm deletion. These commands do not handle bulk deletion.
- Save and confirm-delete report `outcome`. Invalid (`invalid`) means validation blocked submission. A thrown error (`rejected`) can follow a partial write. Inspect visible alerts. `resolved` means the submit handler resolved and close was accepted. After five seconds without confirmation the outcome is `unknown`. Never replay a mutation automatically. Re-inspect, wait for the table to be ready and check rows and cells separately. Persistence and ID generation belong to the host.

## Fill several fields and locate results

After describing an add dialog, use its child form ref and updated dialog ref. Discover the table again after saving.

```sh
pnpm exec rac patch <formRef> '{"name":"Nebula","budget":5000}' --page <pageId>
pnpm exec rac table <dialogRef> save --page <pageId>
pnpm exec rac components --page <pageId>
pnpm exec rac table <tableRef> wait-for name Nebula --timeout 5000 --page <pageId>
pnpm exec rac table <tableRef> find name Nebula --page <pageId>
```

- `patch` takes 1–50 string, number or boolean DOM values for AutoForm or AutoSearch. It validates the value shapes first and then calls set-field sequentially in JavaScript key order. Changes can reveal subsequent controls or trigger instant search. A completed patch confirms event dispatch only. A stopped patch returns applied keys, the failing field and a fix. Earlier edits remain. Inspect before continuing. Nothing is submitted automatically.
- If save returns invalid or rejected, `errors` lists visible alerts with field and message. A dialog-level alert has a null field. Asynchronous or custom UI may require a fresh inspection.
- `find` matches the exact trimmed display text in a visible column of a ready table. `wait-for` polls the same table until a match or timeout (default 5 seconds, maximum 30). Both return count, up to 300 matching rowIds and truncated. Require a unique match before editing. Neither changes filters, scrolls, paginates or retries a write. A match can already exist before the request. Verify the expected ID and changed values.

## Watch form and search data change the UI

In this repository, start `pnpm dev:agent`, open the printed local URL, and select **RAC live demo** under AutoForm or AutoSearch. These examples also work with manual input. RAC operates their real controls and triggers the normal React change handlers.

Click **Start demonstration** for a guided run. The development server inspects fresh controls and sends real RAC `fill` / `click` commands through the same channel as the CLI. Each step shows a hint and highlights what to watch, waits about three seconds before changing data, then holds the result for at least three seconds. Physical page interaction is temporarily blocked; **Stop** and Esc remain available. Completion, cancellation or a connection error releases the lock. A command already in flight may finish while stopping; no subsequent step runs.

The run is bound to this page and connection. Other open pages are untouched; a reload, route change or disconnect ends the run without automatic retries. Only named scenarios declared in the Vite plugin’s optional `demos` configuration may run; the UI cannot submit executable code or arbitrary command steps. The repository definitions live in `test-project/racDemoScenarios.ts`. All demo requests use the existing local-origin and discovery-token gates. Ordinary development, static builds and preview do not enable this feature.

```sh
pnpm rac inspect
# Select the intended page by title and URL; replace every placeholder below.
pnpm rac goto form:rac --page <pageId>
pnpm rac inspect --page <pageId>
pnpm rac fill <project-name-ref> "Nebula" --page <pageId>
pnpm rac fill <project-budget-ref> "4800" --page <pageId>
pnpm rac fill <enabled-ref> true --page <pageId>
# A new field appears. Inspect again and use the NEW refs from now on.
pnpm rac inspect --page <pageId>
pnpm rac fill <internal-code-ref> "RAC-001" --page <pageId>
```

Watch the **Live preview** card and **Current value** update together. Enabling reveals the internal code field; Reset restores Atlas, budget 1200 and the disabled state. A controlled `AutoForm` passes each change to the demo's state setter, and the same state renders the preview. No submit is needed to see the changes.

```sh
pnpm rac goto search:rac --page <pageId>
pnpm rac inspect --page <pageId>
pnpm rac fill <project-name-ref> "Atlas" --page <pageId>
```

In **Instant** mode the count changes from six to two, showing Atlas and Atlas Mobile. Reset restores all six. For **Manual** mode, inspect again, fill the Search mode select with `manual`, then change the project name. The criteria draft changes while the applied criteria and results stay unchanged. Click the Search button using a current ref to apply the draft. For the status filter, use the `options[].value` returned by inspect for Active or Paused; the DOM option value is an index, not the model's `active` / `paused` string.

Refs above are placeholders, never fixed IDs. Find controls by their accessible names and supported actions within the intended component. Every new inspect expires all previous refs; after navigation or a field appears, inspect again. When several servers have ready pages, add `--server <serverId>` too (see [Multiple servers and automatic selection](#multiple-servers-and-automatic-selection)). `fill` changes field values through events; it does not directly replace an arbitrary component data object. Search results update after validation and `onSearch`, so verify the visible result after each action. Use `rac shot` on a managed page to capture the live preview and result list.

## Screenshots and managed pages

Each connected development page has a compact **RAC** entry at the top; click it to open the DevTools toolbar, and use **Minimize** to collapse it again. **Hide** removes the entry so it cannot cover page controls; press **Alt+Shift+D** to restore or bring it forward. Hiding does not stop an active sharing session. **Authorize screenshot** asks the browser to share the current tab; **Stop sharing** ends that permission. **Test screenshot** previews the captured image, **Inspect page** shows the current inspection (and expires previous refs), and **Console** shows recent warnings and errors. The toolbar is enabled only with the development bridge and remains available over native modal dialogs in the document or an open shadow root. Overlays that close on an outside click, such as `AutoDialog`, treat a toolbar click the same way and close. Authorize sharing before opening them: sharing stays active for later shots, which then need no click.

If the selected page has no Playwright connection, `rac shot` opens the toolbar and waits for screenshot authorization. Choose **this tab** in the browser picker. Chromium's Region Capture verifies that the shared surface is the selected tab; a different or unverifiable surface is rejected. This fallback requires a supported desktop Chromium browser in a secure context and captures the visible viewport, including the toolbar or its compact entry. It does not record audio. Sharing remains active for later shots until the user stops it, the browser ends it, or the page disconnects. The browser asks for permission again for a new sharing session.

For managed pages, headless screenshots, or full-page screenshots, install Playwright and its Chromium browser:

```sh
pnpm add -D playwright
pnpm exec playwright install chromium
pnpm exec rac open
pnpm exec rac shot --page <pageId> --out .rac-shots/page.png
```

`open` creates a visible browser page; use `--headless` for CI. `shot` captures the exact selected page without reloading it or rebuilding its route. Add `--full` for a full-page Playwright capture. Manually opened pages can instead connect Playwright through `browserEndpoint` (a local Chromium CDP endpoint), or use the toolbar's authorized current-tab fallback above. It never opens a substitute page. Browser capabilities are separate from RAC component capabilities.

## Options and lifecycle

- `enabled`: defaults to `process.env.RAC_AGENT === "1"`; the plugin only runs in a development server.
- `allowEval`: defaults to `false`; explicitly opt in to the `eval` command.
- `discoveryDir`: defaults to `.rac/servers` under the resolved Vite root.
- `browserEndpoint`: optional local Chromium CDP URL for an existing browser.

Page titles and URLs are refreshed when they change (with a one-second fallback for history updates). Transient polling or acknowledgment failures receive bounded retries; page actions are never replayed. Restarting the development server creates a fresh session.

The server generates a per-start token, checks it on control requests and writes it only to a permission-restricted discovery file. The served HTML contains no secret: pages load a same-origin `/__rac/bootstrap.js` module, and that module receives the token only after the loopback, Host and Origin checks pass. Even when the application is served on a LAN address, the page markup itself leaks no credential — keep the bridge's loopback restriction intact. Discovery files are removed on graceful shutdown; files left by dead processes are deleted automatically by the CLI, and remaining unreachable entries are reported but never trusted. Do not share them. Server shutdown also rejects pending commands and closes browsers it owns. An externally connected browser is disconnected without closing its pages.

One plugin instance serves one running dev server at a time. Attaching the same `reactAutoComponentsDevtools()` object to a second live server is rejected with `RAC-DEVTOOLS-INPUT`; create a fresh plugin instance per running server. Reusing an instance sequentially after the previous server was disposed stays supported, including Vite's restart flow.

## Reproduce table query tests

From the repository root, run `RAC_SEEDS=1,14,42 pnpm exec vitest run tests/table-query-exploration.test.tsx`. Each seed generates 24 controlled table actions. The test checks rendered rows, callback counts and receipts in jsdom without a development server. When the table diverges from the model, it shrinks the sequence while preserving the failure category and prints a Vitest case for the same file. Keep the seed for investigation and the reduced sequence for long-term regression coverage.

## Maintainer release

The component library and DevTools live in one repository and initially share a version. Update both package versions and the DevTools component peer dependency together. `pnpm prepare:test-project` packs both artifacts and installs them into the consumer; it does not use workspace links for the consumer.

The release workflow verifies the tag, validates the packed consumer, and publishes the component before DevTools. The release script checks registry versions and skips an already published version so a partial release can be resumed. Prereleases use the `next` npm tag; stable releases use `latest`. Each npm package needs its own publishing authorization / Trusted Publisher configuration. Local implementation and validation do not publish either package.

Result delivery is bounded: the client returns `RAC-DEVTOOLS-RESULT` instead of disconnecting when a successful result exceeds 512 KiB in UTF-8. The action already ran and is never replayed. Error details and console records are truncated to bounded sizes. The result endpoint accepts at most 2 MiB; command inputs retain their 64 KiB limit.
