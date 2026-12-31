import { useEffect } from "react";
import { devWarn, resetDevWarnings } from "./errors";
import { isProductionBuild } from "./env";
import { checkField, type FieldSchema } from "./fieldAnalysis";

let styleChecked = false;

/** Forget dev-warning dedupe and the one-shot CSS check. Tests only. */
export function resetDevChecks() {
  resetDevWarnings();
  styleChecked = false;
}

/**
 * Warn for field contracts that `AnyField` / `unsafeField` can bypass.
 * `values` is the current form value, so a controlled scalar on a date range is visible.
 */
export function warnFields(
  component: string,
  fields: readonly FieldSchema[] | undefined,
  values?: object,
) {
  if (!fields) return;
  const record = values as Record<string, unknown> | undefined;
  const report = (code: string, problem: string, fix: string) =>
    devWarn(component, code, problem, fix);
  for (const field of fields) checkField(field, record, report);
}

export function warnRowKeys<T extends object>(
  rows: readonly T[] | undefined,
  rowKey: keyof T | ((row: T) => string),
) {
  if (!rows?.length) return;
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const raw =
      typeof rowKey === "function"
        ? rowKey(row)
        : (row as Record<string, unknown>)[rowKey as string];
    if (raw == null || raw === "") {
      devWarn(
        "AutoTable",
        "RAC-TABLE-ROWID",
        `rowKey is missing on row ${index}.`,
        "Every row needs a stable string id. rowKey can be a field name or (row) => string. Selection, expansion, and scrollToRow use it.",
      );
      return;
    }
    const id = String(raw);
    if (seen.has(id)) {
      devWarn(
        "AutoTable",
        "RAC-TABLE-ROWID",
        `rowKey produced duplicate id "${id}".`,
        "rowKey must be unique per loaded row. Duplicate ids collapse selection and virtual row identity.",
      );
    }
    seen.add(id);
  });
}

export function warnTableId(id: string, namespace: string) {
  if (id.trim()) return;
  devWarn(
    "AutoTable",
    "RAC-TABLE-ID",
    `id is empty. Table settings would be stored at "${namespace}:table:".`,
    "Pass a stable id per table. Set AutoConfigProvider namespace so two apps on one origin do not share localStorage keys.",
  );
}

/**
 * style.css sets `--auto-text` on `:root`. If it is missing, the page is unstyled and the DOM does not say why.
 * Warns once per page load.
 */
export function warnIfStylesMissing() {
  if (styleChecked || typeof document === "undefined") return;
  styleChecked = true;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--auto-text")
    .trim();
  if (!value) {
    devWarn(
      "react-auto-components",
      "RAC-CSS-MISSING",
      "style.css is not loaded. --auto-text is unset, so components render with browser defaults and no error.",
      'Import "@zeroman.yang/react-auto-components/style.css" once in the app entry, before the first render.',
    );
  }
}

export function useLibraryStyles() {
  useEffect(() => {
    if (isProductionBuild) return;
    warnIfStylesMissing();
  }, []);
}

export function useFieldWarnings(
  component: string,
  fields: readonly FieldSchema[] | undefined,
  values?: object,
) {
  useEffect(() => {
    if (isProductionBuild) return;
    warnFields(component, fields, values);
  }, [component, fields, values]);
}
