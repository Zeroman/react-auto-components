import { racMessage, valueKind } from "./errors";
import type { ChoiceFieldType } from "./types";
/** Field properties that can be inspected without evaluating the schema. */
export interface FieldSchema {
  name?: string;
  type?: string;
  options?: unknown;
  loadOptions?: unknown;
  render?: unknown;
  component?: string;
  defaultValue?: unknown;
  match?: string;
  search?: { match?: string; searchFields?: readonly string[] };
  min?: number | string;
  max?: number | string;
}

const CHOICE = new Set<ChoiceFieldType>([
  "select",
  "select-v2",
  "virtual-select",
  "radio",
  "checkbox",
  "cascader",
]);

/** Aliases of `"select"` that the next minor release removes. */
const DEPRECATED_SELECT = new Set<string>([
  "auto-select",
  "select-v2",
  "virtual-select",
]);

function isPair(value: unknown): boolean {
  return Array.isArray(value) && value.length === 2;
}

export interface FieldAnalysisOptions {
  values?: object;
  /** Effective widget registry, including inherited provider registrations. */
  components?: Readonly<Record<string, unknown>>;
  /** Allowed row keys for search fields, before transport mapping. */
  searchKeys?: readonly string[];
}
export interface FieldDiagnostic {
  index: number;
  name?: string;
  severity: "error" | "warning";
  code:
    | "RAC-FIELD-DUPLICATE"
    | "RAC-FIELD-OPTIONS"
    | "RAC-FIELD-CUSTOM"
    | "RAC-FIELD-RANGE"
    | "RAC-FIELD-BETWEEN"
    | "RAC-FIELD-COMPONENT"
    | "RAC-FIELD-BOUNDS"
    | "RAC-FIELD-SEARCH-TARGET"
    | "RAC-FIELD-DEPRECATED";
  problem: string;
  fix: string;
  message: string;
}
type Report = (
  code: FieldDiagnostic["code"],
  problem: string,
  fix: string,
) => void;

export function duplicateField(name: string) {
  return [
    "RAC-FIELD-DUPLICATE",
    `fields contains a duplicate name "${name}".`,
    "Give every named field a unique name. Title, tip, append, and button fields have no name and are skipped.",
  ] as const;
}

export function checkField(
  field: FieldSchema,
  record: Record<string, unknown> | undefined,
  report: Report,
) {
  const name = field.name ?? "(unnamed)";
  const missingOptions =
    field.options == null ||
    (Array.isArray(field.options) && field.options.length === 0);
  const supportsLoadOptions =
    field.type === "select" ||
    field.type === "auto-select" ||
    field.type === "select-v2" ||
    field.type === "virtual-select";
  if (
    field.type &&
    missingOptions &&
    (CHOICE.has(field.type as ChoiceFieldType) ||
      field.type === "auto-select") &&
    !(supportsLoadOptions && field.loadOptions)
  ) {
    report(
      "RAC-FIELD-OPTIONS",
      `fields["${name}"] type="${field.type}" has no options.`,
      "Pass options: Option[] or options(values). select may use loadOptions instead, and autocomplete may omit options; radio, checkbox, and cascader need them.",
    );
  }
  if (field.type && DEPRECATED_SELECT.has(field.type)) {
    report(
      "RAC-FIELD-DEPRECATED",
      `fields["${name}"] type="${field.type}" is deprecated and removed in the next minor release.`,
      'Use type: "select". It renders the same control and takes the same props.',
    );
  }
  if (field.type === "custom" && !field.render && !field.component) {
    report(
      "RAC-FIELD-CUSTOM",
      `fields["${name}"] type="custom" has neither render nor component.`,
      "Pass render(context) or component: a key registered on AutoConfigProvider config.fields.",
    );
  }
  // The live value wins over `defaultValue`: a host may patch a scalar into
  // an uncontrolled form after mount, and that is the value in effect.
  const live =
    field.name && record && Object.hasOwn(record, field.name)
      ? record[field.name]
      : undefined;
  const sample = live !== undefined ? live : field.defaultValue;
  if (
    (field.type === "daterange" || field.type === "datetimerange") &&
    sample !== undefined &&
    !isPair(sample)
  ) {
    report(
      "RAC-FIELD-RANGE",
      `fields["${name}"] type="${field.type}" value is ${valueKind(sample)}, not a two-item array.`,
      'Store [start, end]. dateValue "string" uses YYYY-MM-DD; "timestamp" uses epoch milliseconds. Null is an open end.',
    );
  }
  const match = field.search?.match ?? field.match;
  if (match === "between" && sample !== undefined && !isPair(sample)) {
    report(
      "RAC-FIELD-BETWEEN",
      `fields["${name}"] match="between" value is ${valueKind(sample)}, not a two-item array.`,
      "Store [from, to] on this field. A scalar never matches a between query.",
    );
  }
}

/** Returns all diagnostics in input order without invoking field callbacks or logging. */
export function analyzeFields<F extends FieldSchema>(
  fields: readonly F[],
  options: FieldAnalysisOptions = {},
): FieldDiagnostic[] {
  const issues: FieldDiagnostic[] = [];
  const seen = new Set<string>();
  const keys = options.searchKeys && new Set(options.searchKeys);
  fields.forEach((field, index) => {
    const { name, type, min, max, component, render, search } = field;
    const report: Report = (code, problem, fix) => {
      issues.push({
        index,
        name,
        code,
        problem,
        fix,
        severity:
          code === "RAC-FIELD-OPTIONS" || code === "RAC-FIELD-DEPRECATED"
            ? "warning"
            : "error",
        message: racMessage("FieldSchema", code, problem, fix),
      });
    };
    if (name) {
      if (seen.has(name)) report(...duplicateField(name));
      seen.add(name);
    }
    checkField(
      field,
      options.values as Record<string, unknown> | undefined,
      report,
    );
    if (
      !render &&
      component &&
      options.components &&
      (!Object.hasOwn(options.components, component) ||
        typeof options.components[component] !== "function")
    )
      report(
        "RAC-FIELD-COMPONENT",
        `fields[${index}] references unregistered component "${component}".`,
        "Register the component in AutoConfigProvider config.fields or correct the component key.",
      );
    if (
      !render &&
      !component &&
      (type === "integer" || type === "float" || type === "percentage") &&
      typeof min === "number" &&
      typeof max === "number" &&
      min > max
    )
      report(
        "RAC-FIELD-BOUNDS",
        `fields[${index}] has min ${min} greater than max ${max}.`,
        "Set min to a value less than or equal to max.",
      );
    if (!name || (!keys && search?.searchFields === undefined)) return;
    const targets = search?.searchFields ?? [name];
    if (!targets.length)
      report(
        "RAC-FIELD-SEARCH-TARGET",
        `fields[${index}] has an empty search.searchFields list.`,
        "Provide at least one query key or omit searchFields to use the field name.",
      );
    else if (keys)
      for (const target of new Set(targets)) {
        if (!keys.has(target))
          report(
            "RAC-FIELD-SEARCH-TARGET",
            `fields[${index}] targets unknown query key "${target}".`,
            "Use a key from searchKeys or correct the supplied list of query keys.",
          );
      }
  });
  return issues;
}
