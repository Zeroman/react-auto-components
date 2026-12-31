import { inspectLayout } from "./layout.js";
import { RacError } from "./errors.js";
import type { NavigationAdapter } from "./protocol.js";

const componentSelectors: Record<string, string> = {
  AutoForm: "form.auto-form",
  AutoTable: ".auto-table",
  AutoSearch: ".auto-search",
  AutoDialog: '.auto-dialog,[data-testid="rac-dialog"]',
  AutoTabs: ".auto-tabs",
  AutoMenu: ".auto-menu",
  AutoChat: ".auto-chat",
};
const componentRoots = Object.values(componentSelectors).join(",");
const interactive =
  'button,input:not([type="hidden"]),textarea,select,a[href],[role="button"],[role="tab"],[role="combobox"],[contenteditable="true"],form';
export function createPageDriver(allowEval = false) {
  let serial = 0;
  const documentId = crypto.randomUUID().slice(0, 8);
  let refs = new Map<string, HTMLElement>();
  const visible = (el: HTMLElement) =>
    el.getClientRects().length > 0 &&
    getComputedStyle(el).visibility !== "hidden" &&
    !el.closest('[hidden],[inert],[aria-hidden="true"]');
  const label = (el: HTMLElement) => {
    const labelled = el
      .getAttribute("aria-labelledby")
      ?.split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? "")
      .join(" ");
    const labels =
      "labels" in el
        ? Array.from((el as HTMLInputElement).labels ?? [])
            .map((l) => l.textContent ?? "")
            .join(" ")
        : "";
    return (
      el.getAttribute("aria-label") ||
      labelled ||
      labels ||
      el.getAttribute("placeholder") ||
      el.textContent ||
      el.getAttribute("title") ||
      ""
    )
      .trim()
      .slice(0, 200);
  };
  const role = (el: HTMLElement) =>
    el.getAttribute("role") ??
    {
      BUTTON: "button",
      SELECT: "combobox",
      TEXTAREA: "textbox",
      A: "link",
      FORM: "form",
      INPUT: (() => {
        const type = (el as HTMLInputElement).type;
        if (type === "checkbox") return "checkbox";
        if (type === "radio") return "radio";
        if (type === "number") return "spinbutton";
        if (type === "range") return "slider";
        if (type === "search") return "searchbox";
        // Button-like inputs act as buttons, not textboxes.
        if (["button", "submit", "reset", "image"].includes(type))
          return "button";
        return "textbox";
      })(),
    }[el.tagName] ??
    el.tagName.toLowerCase();
  function lookup(ref: unknown) {
    const el = refs.get(String(ref));
    if (!el?.isConnected)
      throw new RacError(
        "RAC-PAGE-REF",
        "The element reference is missing or stale.",
        "Run rac inspect --page <pageId> and use a ref from that inspection.",
      );
    return el;
  }
  function actionable(el: HTMLElement) {
    if (
      !visible(el) ||
      el.matches(':disabled,[aria-disabled="true"]') ||
      el.closest("[inert]")
    )
      throw new RacError(
        "RAC-PAGE-ACTION",
        "The element is hidden or disabled.",
        "Inspect the page and wait until the target is visible and enabled.",
      );
  }
  function adapters() {
    const detail: { adapters: NavigationAdapter[] } = { adapters: [] };
    window.dispatchEvent(
      new CustomEvent("rac:discover-navigation", { detail }),
    );
    return detail.adapters;
  }
  function navigation() {
    const found = adapters();
    if (found.length !== 1)
      throw new RacError(
        "RAC-PAGE-NAVIGATION",
        found.length
          ? "Several navigation providers are mounted."
          : "This page has no RAC navigation provider.",
        "Mount one AutoNavigationProvider for navigation commands, or use the page's visible controls.",
      );
    return found[0];
  }
  function fieldState(el: HTMLElement) {
    const input =
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement;
    return {
      ...(input
        ? {
            value:
              el instanceof HTMLInputElement && el.type === "password"
                ? undefined
                : el.value,
            readOnly: el.hasAttribute("readonly"),
            invalid:
              !el.validity.valid || el.getAttribute("aria-invalid") === "true",
          }
        : {}),
      ...(el instanceof HTMLInputElement &&
      ["checkbox", "radio"].includes(el.type)
        ? { checked: el.checked }
        : el.getAttribute("role") === "switch"
          ? { checked: el.getAttribute("aria-checked") === "true" }
          : {}),
      ...(el instanceof HTMLSelectElement
        ? {
            options: Array.from(el.options).map((option) => ({
              value: option.value,
              label: option.label,
              disabled: option.disabled,
            })),
          }
        : {}),
      ...(el.getAttribute("aria-selected")
        ? { selected: el.getAttribute("aria-selected") === "true" }
        : {}),
    };
  }
  // AutoSearch owns its inline form, but never owns controls of nested widgets.
  function ownedControls(root: HTMLElement, selector: string) {
    return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
      (el) => {
        const owner = el.closest(componentRoots);
        return (
          visible(el) &&
          (owner === root ||
            (root.matches(".auto-search") &&
              owner?.matches("form.auto-form") &&
              owner.parentElement === root))
        );
      },
    );
  }
  function singleControl(controls: HTMLElement[]) {
    if (controls.length !== 1)
      throw new RacError(
        "RAC-PAGE-ACTION",
        "Expected exactly one visible control in the selected component.",
        "Inspect the component and use an individual control ref for missing or composite fields.",
      );
    return controls[0];
  }
  function tableDialog(el: HTMLElement) {
    if (!el.matches('[data-testid="rac-dialog"]')) return;
    const marker = el.querySelector<HTMLElement>(
      ":scope > footer > [data-table-action]",
    );
    if (!marker) return;
    return {
      tableId: marker.dataset.tableId,
      operation: marker.dataset.tableAction,
      rowId: marker.dataset.tableRow,
      available: marker.dataset.available === "true",
    };
  }

  // A controlled component can reuse the same portal or table DOM node for
  // a different record. Bind actions to the identity observed at inspection.
  const tableIdentities = new WeakMap<HTMLElement, string>();
  function tableIdentity(el: HTMLElement) {
    return JSON.stringify([el.dataset.testid, tableDialog(el)]);
  }
  function tableError(problem: string): never {
    throw new RacError(
      "RAC-PAGE-ACTION",
      problem,
      "Inspect the intended table or dialog again, check its operation and row ID, and use an available action.",
    );
  }

  function boundedTimeout(raw: unknown) {
    const n = Number(raw ?? 5000);
    return Number.isFinite(n) ? Math.min(Math.max(n, 1), 30000) : 5000;
  }
  async function tableAction(
    root: HTMLElement,
    payload: Record<string, unknown>,
  ) {
    const { action, rowId } = payload;
    actionable(root);
    if (tableIdentities.get(root) !== tableIdentity(root))
      tableError("The table or dialog target has changed since inspection.");
    const dialog = tableDialog(root);
    if (dialog) {
      if (action === "cancel") {
        const cancel = singleControl(
          ownedControls(
            root,
            ':scope > footer > button[data-testid="rac-cancel"]',
          ),
        );
        actionable(cancel);
        cancel.click();
        return { executed: true, ...dialog };
      }
      if (
        !dialog.available ||
        (dialog.operation === "delete"
          ? action !== "confirm-delete" ||
            typeof rowId !== "string" ||
            !rowId ||
            rowId !== dialog.rowId
          : action !== "save" ||
            !["add", "edit"].includes(dialog.operation ?? ""))
      )
        tableError("The action or row ID does not match this table dialog.");
      const button = singleControl(
        ownedControls(root, ':scope > footer > button[data-testid="rac-ok"]'),
      );
      actionable(button);
      // A detached dialog or timeout alone never proves a successful write.
      const outcome = await new Promise<string>((resolve, reject) => {
        const finish = (status: string) => {
          clearTimeout(timer);
          root.removeEventListener("rac:table-result", receive);
          resolve(status);
        };
        const receive = (event: Event) => {
          if (event.target === root)
            finish((event as CustomEvent<string>).detail);
        };
        const timer = setTimeout(() => finish("unknown"), 5000);
        root.addEventListener("rac:table-result", receive);
        try {
          button.click();
        } catch (error) {
          clearTimeout(timer);
          root.removeEventListener("rac:table-result", receive);
          reject(error);
        }
      });
      if (outcome === "invalid" || outcome === "rejected") {
        // React commits its inline errors after the submit handler settles;
        // WebKit may flush scheduled renders after the first macrotask.
        const readErrors = () =>
          Array.from(root.querySelectorAll<HTMLElement>('[role="alert"]'))
            .filter(
              (node) =>
                visible(node) &&
                node.closest('[data-testid="rac-dialog"]') === root,
            )
            .map((node) => ({
              field:
                node.closest<HTMLElement>("[data-field]")?.dataset.field ?? null,
              message: node.textContent?.trim().slice(0, 500),
            }));
        let errors: ReturnType<typeof readErrors> = [];
        for (let i = 0; i < 6; i++) {
          await new Promise((resolve) => setTimeout(resolve, i === 0 ? 0 : 16));
          errors = readErrors();
          if (errors.length) break;
        }
        return { executed: true, ...dialog, outcome, errors };
      }
      return { executed: true, ...dialog, outcome };
    }
    if (!root.matches(".auto-table"))
      tableError("Expected an AutoTable or single-record table dialog.");
    if (action === "find" || action === "wait-for") {
      const { column, text } = payload;
      if (typeof column !== "string" || !column || typeof text !== "string")
        tableError("Expected a visible column key and exact display text.");
      const deadline = Date.now() + boundedTimeout(payload.timeout);
      for (;;) {
        if (
          lookup(payload.ref) !== root ||
          tableIdentities.get(root) !== tableIdentity(root)
        )
          tableError("The table changed while waiting.");
        actionable(root);
        if (root.dataset.loadState === "ready") {
          if (
            !ownedControls(root, "th[data-column-key]").some(
              (th) => th.dataset.columnKey === column,
            )
          )
            tableError("No visible column matches that key.");
          const ids = ownedControls(root, "tr[data-row-id]")
            .filter((row) =>
              Array.from(
                row.querySelectorAll<HTMLElement>(
                  ":scope > td[data-column-key]",
                ),
              ).some(
                (cell) =>
                  cell.dataset.columnKey === column &&
                  visible(cell) &&
                  !cell.querySelector(".auto-skeleton") &&
                  (cell.innerText ?? cell.textContent ?? "").trim() === text,
              ),
            )
            .map((row) => row.dataset.rowId);
          if (action === "find" || ids.length)
            return {
              count: ids.length,
              rowIds: ids.slice(0, 300),
              truncated: ids.length > 300,
            };
        } else if (action === "find" || root.dataset.loadState !== "loading")
          tableError("The table is not ready.");
        if (Date.now() >= deadline)
          throw new RacError(
            "RAC-DEVTOOLS-TIMEOUT",
            "No matching rendered cell appeared before the timeout.",
            "Check the current page, filters and display formatting before repeating the read.",
          );
        await new Promise((resolve) => setTimeout(resolve, 75));
      }
    }
    const rows = ownedControls(root, "tr[data-row-id]");
    const { loadState, pageIndex, pageSize, total } = root.dataset;
    const state = {
      loadState,
      pageIndex: Number(pageIndex),
      pageSize: Number(pageSize),
      total: Number(total),
    };
    if (action === "state" || action === "explain" || action === "apply" || action === "verify") {
      const keys = ownedControls(root, "th[data-column-key]").map(
        (cell) => cell.dataset.columnKey,
      );
      if (action !== "state") {
        const detail = {
          keys,
          candidate: payload.candidate,
          receipt: payload.receipt,
          result: undefined as { outcome?: string } | undefined,
        };
        root.dispatchEvent(new CustomEvent(`rac:table-${action}`, { detail }));
        if (!detail.result)
          tableError("Query commands require a matching development build of AutoTable.");
        if (action === "verify" && detail.result.outcome === "ready")
          return { ...detail.result, ...state };
        return detail.result;
      }
      const detail: { state?: object; keys: typeof keys } = { keys };
      root.dispatchEvent(new CustomEvent("rac:table-state", { detail }));
      if (!detail.state)
        tableError("Table state requires a matching development build of AutoTable.");
      return { ...state, ...detail.state };
    }
    if (action === "rows")
      return {
        ...state,
        rendered: rows.length,
        rowIds: rows.slice(0, 300).map((row) => row.dataset.rowId),
        truncated: rows.length > 300,
      };
    if (loadState !== "ready" && action !== "refresh")
      tableError("The table is not ready.");
    let button: HTMLElement;
    if (action === "add" || action === "refresh") {
      button = singleControl(
        ownedControls(root, `button[data-testid="rac-${action}"]`),
      );
    } else {
      if (
        typeof rowId !== "string" ||
        !rowId ||
        !["get", "edit", "delete"].includes(String(action))
      )
        tableError("Expected a row action and an exact nonempty row ID.");
      const matches = rows.filter((row) => row.dataset.rowId === rowId);
      if (action === "get" && !matches.length)
        return { ...state, rowId, found: false };
      if (matches.length !== 1)
        tableError("Expected exactly one rendered row matching that ID.");
      const row = matches[0];
      if (action === "get") {
        const cells = Array.from(
          row.querySelectorAll<HTMLElement>(":scope > td[data-column-key]"),
        )
          .filter(visible)
          .map((cell) => ({
            key: cell.dataset.columnKey,
            text: (cell.innerText ?? cell.textContent ?? "")
              .trim()
              .slice(0, 1000),
          }));
        return { ...state, rowId, found: true, cells };
      }
      if (action !== "edit" && action !== "delete")
        tableError("Unsupported table action.");
      button = singleControl(
        ownedControls(root, ".auto-row-actions > button").filter(
          (b) =>
            b.closest("tr") === row &&
            b.dataset.testid === "rac-" + action + "-" + rowId,
        ),
      );
    }
    actionable(button);
    button.click();
    return { executed: true, action, rowId };
  }

  function inspect(mode: string, target?: unknown) {
    const nextRefs = new Map<string, HTMLElement>();
    const matched = Object.entries(componentSelectors).flatMap(
      ([type, selector]) =>
        Array.from(document.querySelectorAll<HTMLElement>(selector))
          .filter(visible)
          .map((el) => {
            const ref = `${documentId}_e${++serial}`;
            nextRefs.set(ref, el);
            if (type === "AutoTable" || type === "AutoDialog")
              tableIdentities.set(el, tableIdentity(el));
            const id = el.id || el.getAttribute("data-testid") || undefined;
            return {
              ref,
              id,
              type,
              name:
                el.getAttribute("aria-label") ??
                el.getAttribute("data-testid") ??
                type,
              actions:
                type === "AutoTable" ||
                (type === "AutoDialog" && tableDialog(el))
                  ? ["dom", "table"]
                  : type === "AutoSearch"
                    ? ["dom", "set-field", "patch", "search"]
                    : type === "AutoForm"
                      ? ["dom", "set-field", "patch"]
                      : ["dom"],
              el,
            };
          }),
    );
    // AutoSearch renders its own inline `<form class="auto-form">`; that
    // internal form is not an AutoForm instance. Genuine nested components
    // (e.g. an AutoForm inside AutoTabs) keep their own group, and elements
    // attribute to the innermost containing component.
    const ghostInternal = ".auto-search > .auto-form";
    const components = matched.filter(
      (c) => !(c.type === "AutoForm" && c.el.matches(ghostInternal)),
    );
    const owner = (el: HTMLElement) => {
      let best: (typeof components)[number] | undefined;
      for (const candidate of components) {
        if (!candidate.el.contains(el)) continue;
        if (!best || best.el.contains(candidate.el)) best = candidate;
      }
      return best;
    };
    const summary = ({
      id,
      ref,
      type,
      name,
      el,
    }: (typeof components)[number]) => ({
      id,
      ref,
      type,
      name,
      ...(type === "AutoDialog" ? { table: tableDialog(el) } : {}),
    });
    if (mode === "components") {
      refs = nextRefs;
      return { components: components.map(summary) };
    }
    function readDiagnostics(scope: (typeof components)[number]):
      | { severity: "error" | "warning" }[]
      | undefined {
      const form =
        scope.type === "AutoForm"
          ? scope.el
          : scope.type === "AutoSearch"
            ? scope.el.querySelector(":scope > form.auto-form")
            : null;
      const diagnose = form && Reflect.get(form, Symbol.for("rac.form.diagnostics"));
      return typeof diagnose === "function" ? diagnose() : undefined;
    }
    if (mode === "audit") {
      const forms = components.filter(
        (c) => c.type === "AutoForm" || c.type === "AutoSearch",
      );
      const unavailable: ReturnType<typeof summary>[] = [];
      const diagnostics = forms.flatMap((form) => {
        const component = summary(form);
        const issues = readDiagnostics(form);
        if (!issues) {
          unavailable.push(component);
          return [];
        }
        return issues.map((issue) => ({ ...issue, component }));
      });
      const errors = diagnostics.filter((d) => d.severity === "error");
      const warnings = diagnostics.filter((d) => d.severity === "warning");
      refs = nextRefs;
      return {
        checked: forms.length - unavailable.length,
        unavailable,
        errors: errors.length,
        warnings: warnings.length,
        diagnostics: [...errors, ...warnings],
      };
    }
    let scope: (typeof components)[number] | undefined;
    if (mode === "describe" || target !== undefined) {
      const matches = components.filter(
        (c) =>
          typeof target === "string" &&
          target &&
          (c.id === target || refs.get(target) === c.el),
      );
      if (matches.length !== 1)
        throw new RacError(
          "RAC-DEVTOOLS-INPUT",
          "Expected one visible component matching the supplied id or ref.",
          "Run rac components --page <pageId> and use a current unique component ref.",
        );
      scope = matches[0];
    }
    refs = nextRefs;
    const root = scope?.el ?? document;
    if (mode === "describe" && scope) {
      const owned = (selector: string) =>
        Array.from(root.querySelectorAll<HTMLElement>(selector)).filter(
          (el) => visible(el) && owner(el) === scope,
        );
      const fields = owned("[data-field]").map((el) => {
        const input = el.querySelector<HTMLInputElement>(
          "input:not([type=hidden])",
        );
        return {
          key: el.dataset.field,
          type: el.dataset.fieldType,
          required:
            el.dataset.fieldRequired === undefined
              ? undefined
              : el.dataset.fieldRequired === "true",
          label: el
            .querySelector(":scope > label")
            ?.textContent?.trim()
            .slice(0, 160),
          min: input?.min || undefined,
          max: input?.max || undefined,
        };
      });
      const diagnostics = readDiagnostics(scope);
      const rows = owned("tr[data-row-id]");
      return {
        ...summary(scope),
        actions: scope.actions,
        ...(diagnostics && { diagnostics }),
        fields,
        children: components
          .filter(
            (c) => c.el.parentElement && owner(c.el.parentElement) === scope,
          )
          .map(summary),
        ...(scope.type === "AutoTable"
          ? {
              rowKey: scope.el.dataset.rowKey,
              loading:
                owned(".auto-table-scroll")[0]?.getAttribute("aria-busy") ===
                "true",
              columns: owned("th[data-column-key]").map(
                (el) => el.dataset.columnKey,
              ),
              renderedRows: rows.length,
              controls: [
                ...new Set(
                  owned("button[data-testid]")
                    .filter(
                      (el) =>
                        !el.matches(":disabled,[aria-disabled=true]") &&
                        !el.closest("[inert]"),
                    )
                    .map((el) =>
                      el.dataset.testid
                        ?.match(
                          /^rac-(delete-selected$|add$|refresh$|edit-|delete-)/,
                        )?.[1]
                        ?.replace(/-$/, ""),
                    )
                    .filter(Boolean),
                ),
              ],
            }
          : {}),
      };
    }
    const interactiveAll = Array.from(
      root.querySelectorAll<HTMLElement>(interactive),
    );
    if (scope?.el.matches(interactive)) interactiveAll.unshift(scope.el);
    const visibleInteractive = interactiveAll.filter(
      (el) => visible(el) && (!scope || owner(el) === scope),
    );
    const elements = visibleInteractive.slice(0, 300).map((el) => {
      const ref = `${documentId}_e${++serial}`;
      refs.set(ref, el);
      const actions =
        el instanceof HTMLFormElement
          ? ["submit", "validate", "dom"]
          : ["click", "dom", "wait"];
      // Advertise fill exactly where the fill implementation would act:
      // editable values plus checkbox/radio state, not readonly, disabled or
      // button-like inputs.
      const fillable =
        !el.matches(':disabled,[aria-disabled="true"]') &&
        (el instanceof HTMLSelectElement ||
          el.isContentEditable ||
          el.getAttribute("role") === "switch" ||
          (el instanceof HTMLTextAreaElement && !el.readOnly) ||
          (el instanceof HTMLInputElement &&
            !el.readOnly &&
            !["file", "button", "submit", "reset", "image", "hidden"].includes(
              el.type,
            )));
      if (fillable) actions.push("fill");
      return {
        ...fieldState(el),
        ref,
        role: role(el),
        name: label(el),
        tag: el.tagName.toLowerCase(),
        field:
          el.getAttribute("name") ??
          el.closest<HTMLElement>("[data-field]")?.dataset.field ??
          undefined,
        rowId: el.closest<HTMLElement>("tr[data-row-id]")?.dataset.rowId,
        testid: el.getAttribute("data-testid") ?? undefined,
        disabled: el.matches(':disabled,[aria-disabled="true"]'),
        required: el.hasAttribute("required"),
        actions,
        component: owner(el)?.name,
      };
    });
    const nav = adapters();
    // Fields follow the same nearest-owner rule as `component` above: a
    // nested component keeps its own fields instead of every ancestor
    // listing all of its descendants.
    const ownerRef = new Map<string, string>();
    for (const element of elements) {
      const el = refs.get(element.ref);
      const ownerComponent = el && owner(el);
      if (ownerComponent) ownerRef.set(element.ref, ownerComponent.ref);
    }
    return {
      title: document.title,
      url: location.href,
      alerts: Array.from(root.querySelectorAll<HTMLElement>('[role="alert"]'))
        .filter(visible)
        .map((el) => el.textContent?.trim().slice(0, 500)),
      elements,
      components: (scope ? [scope] : components).map(
        ({ el, ...component }) => ({
          ...component,
          ...(component.type === "AutoDialog"
            ? { table: tableDialog(el) }
            : {}),
          fields: [...ownerRef]
            .filter(([, ref]) => ref === component.ref)
            .map(([elementRef]) => elementRef),
        }),
      ),
      navigation:
        nav.length === 1
          ? { available: true, state: nav[0].getState() }
          : { available: false, providers: nav.length },
      // Truncation counts what inspection could actually list: visible
      // interactive elements, not hidden Tab/Dialog content.
      truncated: visibleInteractive.length > 300,
    };
  }
  async function execute(
    cmd: string,
    payload: Record<string, unknown> = {},
  ): Promise<unknown> {
    if (cmd === "layout" || cmd === "responsive-sample") {
      if (cmd === "responsive-sample")
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      const next = new Map<string, HTMLElement>();
      const controls = Array.from(
        document.querySelectorAll<HTMLElement>(interactive),
      ).filter(visible);
      if (cmd === "responsive-sample") return inspectLayout(controls);
      const result = inspectLayout(controls, (el) => {
        const ref = `${documentId}_e${++serial}`;
        next.set(ref, el);
        return ref;
      });
      refs = next;
      return result;
    }
    if (["inspect", "components", "describe", "audit"].includes(cmd))
      return inspect(cmd, payload.component);
    if (cmd === "state") return navigation().getState();
    if (cmd === "goto" || cmd === "replace") {
      if (typeof payload.target !== "string")
        throw new RacError(
          "RAC-DEVTOOLS-INPUT",
          "Navigation needs a target string.",
          "Pass a route such as rac goto table:local --page <pageId>.",
        );
      return navigation()[cmd](payload.target, {
        params: payload.params as Record<string, string> | undefined,
      });
    }
    if (cmd === "setParams")
      return navigation().setParams(
        (payload.params as Record<string, string | null>) ?? {},
      );
    if (cmd === "eval") {
      if (!allowEval)
        throw new RacError(
          "RAC-DEVTOOLS-EVAL",
          "JavaScript evaluation is disabled.",
          "Explicitly set allowEval: true in the development plugin if evaluation is required.",
        );
      // Exactly one evaluation: never retry a throwing expression as a statement.
      const source = String(payload.code ?? "");
      let fn: () => unknown;
      try {
        fn = new Function(`return (${source})`) as () => unknown;
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
        fn = new Function(source) as () => unknown;
      }
      const value = await fn();
      return value === undefined ? null : value;
    }
    let el = lookup(payload.ref);
    if (cmd === "table") return tableAction(el, payload);
    if (cmd === "patch") {
      const values = payload.values;
      const entries =
        values && typeof values === "object" && !Array.isArray(values)
          ? Object.entries(values)
          : [];
      if (
        !entries.length ||
        entries.length > 50 ||
        entries.some(
          ([key, v]) =>
            !key ||
            !(
              typeof v === "string" ||
              typeof v === "boolean" ||
              (typeof v === "number" && Number.isFinite(v))
            ),
        )
      )
        throw new RacError(
          "RAC-DEVTOOLS-INPUT",
          "Expected 1 to 50 scalar field values.",
          "Supply a JSON object of field keys and string, boolean or finite number DOM values.",
        );
      const applied: string[] = [];
      for (const [field, value] of entries) {
        try {
          await execute("set-field", {
            ref: payload.ref,
            field,
            value: String(value),
          });
          applied.push(field);
          // Let React mount dependent controls before resolving the next key.
          await new Promise((resolve) => setTimeout(resolve, 0));
        } catch (error) {
          if (!(error instanceof RacError)) throw error;
          return {
            executed: false,
            outcome: "stopped",
            applied,
            field,
            code: error.code,
            problem: error.problem,
            fix: error.fix,
          };
        }
      }
      return { executed: true, outcome: "completed", applied };
    }
    if (cmd === "set-field" || cmd === "search") {
      actionable(el);
      if (
        !el.matches(".auto-search") &&
        !(
          cmd === "set-field" &&
          el.matches("form.auto-form:not(.auto-search > .auto-form)")
        )
      )
        throw new RacError(
          "RAC-PAGE-ACTION",
          "This command requires a matching component ref.",
          "Use the latest AutoSearch ref or, for set-field, an AutoForm ref.",
        );
      if (cmd === "set-field") {
        if (
          typeof payload.field !== "string" ||
          !payload.field ||
          typeof payload.value !== "string"
        )
          throw new RacError(
            "RAC-DEVTOOLS-INPUT",
            "Missing field key or string value.",
            "Pass a field key and its DOM value.",
          );
        const wrapper = singleControl(
          ownedControls(el, "[data-field]").filter(
            (c) => c.dataset.field === payload.field,
          ),
        );
        const control = singleControl(
          ownedControls(
            el,
            'input:not([type="hidden"]),textarea,select,[role="switch"],[contenteditable="true"]',
          ).filter((c) => c.closest("[data-field]") === wrapper),
        );
        if (
          wrapper.querySelector('[role="combobox"]:not(select)') ||
          control.matches('input[type="password"],input[type="radio"]')
        )
          throw new RacError(
            "RAC-PAGE-ACTION",
            "This control requires an explicit element ref.",
            "Inspect the component and operate the individual control.",
          );
        el = control;
        cmd = "fill";
      } else if (payload.action === "state") {
        const keys = ownedControls(
          el,
          'input:not([type="hidden"]):not([type="password"]),select,textarea,[role="switch"],[role="combobox"]',
        )
          .map((c) => c.closest<HTMLElement>("[data-field]")?.dataset.field)
          .filter(Boolean);
        const detail: { state?: unknown; keys: typeof keys } = { keys };
        el.dispatchEvent(new CustomEvent("rac:search-state", { detail }));
        if (!detail.state)
          throw new RacError(
            "RAC-PAGE-ACTION",
            "The search state provider is unavailable.",
            "Use a matching development build of AutoSearch.",
          );
        return {
          ...detail.state,
          alerts: ownedControls(el, '[role="alert"]').map((a) =>
            a.textContent?.trim().slice(0, 500),
          ),
        };
      } else if (payload.action === "apply" || payload.action === "reset") {
        const id =
          payload.action === "apply" ? "rac-search" : "rac-search-reset";
        el = singleControl(ownedControls(el, `button[data-testid="${id}"]`));
        cmd = "click";
      } else
        throw new RacError(
          "RAC-DEVTOOLS-INPUT",
          "Invalid search action.",
          "Choose state, apply or reset.",
        );
    }
    if (cmd === "dom")
      return {
        ...fieldState(el),
        text: el.textContent?.trim().slice(0, 4000),
        visible: visible(el),
        tag: el.tagName.toLowerCase(),
      };
    if (cmd === "wait") {
      const deadline = Date.now() + boundedTimeout(payload.timeout);
      while (Date.now() < deadline) {
        if (el.isConnected && visible(el)) return { visible: true };
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new RacError(
        "RAC-DEVTOOLS-TIMEOUT",
        "The referenced element did not become visible.",
        "Inspect the page again; use a current ref and check the application's loading state.",
      );
    }
    actionable(el);
    if (cmd === "click") {
      el.click();
      return { executed: true };
    }
    if (cmd === "fill") {
      const value = String(payload.value ?? "");
      if (el.matches("[readonly]"))
        throw new RacError(
          "RAC-PAGE-ACTION",
          "The field is read-only.",
          "Choose an editable field from rac inspect.",
        );
      if (
        el instanceof HTMLInputElement &&
        ["checkbox", "radio"].includes(el.type)
      ) {
        if (!["true", "false"].includes(value))
          throw new RacError(
            "RAC-DEVTOOLS-INPUT",
            "Checkbox and radio values must be true or false.",
            "Pass true or false as the fill value.",
          );
        if (el.checked !== (value === "true")) el.click();
        if (el.checked !== (value === "true"))
          throw new RacError(
            "RAC-PAGE-ACTION",
            "The control did not accept that checked state.",
            "Choose the intended radio option or inspect the controlled field.",
          );
      } else if (el.getAttribute("role") === "switch") {
        if (!["true", "false"].includes(value))
          throw new RacError(
            "RAC-DEVTOOLS-INPUT",
            "Checkbox and radio values must be true or false.",
            "Pass true or false as the fill value.",
          );
        const current = el.getAttribute("aria-checked") === "true";
        if (current !== (value === "true")) {
          el.click();
          await new Promise((r) => setTimeout(r, 0));
        }
        if ((el.getAttribute("aria-checked") === "true") !== (value === "true"))
          throw new RacError(
            "RAC-PAGE-ACTION",
            "The control did not accept that checked state.",
            "Choose the intended radio option or inspect the controlled field.",
          );
      } else if (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement
      ) {
        if (
          el instanceof HTMLInputElement &&
          ["file", "button", "submit", "reset", "image", "hidden"].includes(
            el.type,
          )
        )
          throw new RacError(
            "RAC-PAGE-ACTION",
            "This input does not support text filling.",
            "Use an action supported by the selected input type.",
          );
        if (
          el instanceof HTMLSelectElement &&
          !Array.from(el.options).some((o) => o.value === value && !o.disabled)
        )
          throw new RacError(
            "RAC-PAGE-ACTION",
            "The requested select option is unavailable.",
            "Inspect the select's options and choose an enabled value.",
          );
        const proto =
          el instanceof HTMLInputElement
            ? HTMLInputElement.prototype
            : el instanceof HTMLTextAreaElement
              ? HTMLTextAreaElement.prototype
              : HTMLSelectElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      } else if (el.getAttribute("role") === "switch") {
        if (!["true", "false"].includes(value))
          throw new RacError(
            "RAC-DEVTOOLS-INPUT",
            "Checkbox and radio values must be true or false.",
            "Pass true or false as the fill value.",
          );
        const current = el.getAttribute("aria-checked") === "true";
        if (current !== (value === "true")) {
          el.click();
          await new Promise((r) => setTimeout(r, 0));
        }
        if ((el.getAttribute("aria-checked") === "true") !== (value === "true"))
          throw new RacError(
            "RAC-PAGE-ACTION",
            "The control did not accept that checked state.",
            "Choose the intended radio option or inspect the controlled field.",
          );
      } else if (el.isContentEditable) {
        el.textContent = value;
        el.dispatchEvent(new Event("input", { bubbles: true }));
      } else
        throw new RacError(
          "RAC-PAGE-ACTION",
          "The selected element is not an editable field.",
          "Choose a ref whose actions include fill.",
        );
      return { executed: true };
    }
    if (
      (cmd === "submit" || cmd === "validate") &&
      el instanceof HTMLFormElement
    ) {
      const valid = el.checkValidity();
      if (cmd === "submit" && valid) el.requestSubmit();
      return {
        valid,
        submitted: cmd === "submit" && valid,
        validation: "native",
      };
    }
    throw new RacError(
      "RAC-PAGE-ACTION",
      `Unsupported action "${cmd}" for this element.`,
      "Use an action returned by rac inspect.",
    );
  }
  return { execute };
}
