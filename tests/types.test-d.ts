import type { Field, AutoSelectOption, AutoTableProps } from "../src";
type Model = { count: number; name: string };
const good: Field<Model> = { name: "count", defaultValue: 1 };
// @ts-expect-error default values follow the field type
const bad: Field<Model> = { name: "count", defaultValue: "wrong" };
// @ts-expect-error fields must exist on the model
const missing: Field<Model> = { name: "missing" };
// @ts-expect-error local data and remote source cannot both own rows
const owners: AutoTableProps<Model> = {
  id: "x",
  rowKey: "name",
  data: [],
  dataSource: async () => ({ rows: [], total: 0 }),
};
void good;
void bad;
void missing;
void owners;

type Choice = {
  status: string;
  created: string;
  amount: number;
  period: [string, string];
};
const choice: Field<Choice> = {
  name: "status",
  type: "select",
  options: [{ value: "open", label: "Open" }],
};
// @ts-expect-error select requires options or loadOptions
const choiceMissing: Field<Choice> = { name: "status", type: "select" };
const range: Field<Choice> = {
  name: "period",
  type: "daterange",
  defaultValue: ["2026-01-01", "2026-01-31"],
};
// @ts-expect-error daterange rejects a scalar model value
const rangeScalar: Field<Choice> = {
  name: "created",
  type: "daterange",
  defaultValue: "2026-01-01",
};
const between: Field<{ amount: [number, number] }> = {
  name: "amount",
  search: { match: "between" },
};
const virtualSelect: Field<Choice> = {
  name: "status",
  type: "virtual-select",
  options: [{ value: "open", label: "Open" }],
};
const autoSelectRemote: Field<Choice> = {
  name: "status",
  type: "auto-select",
  selectType: "radio",
  loadOptions: async ({ page, pageSize }) => ({
    options: [{ value: `p-${page}`, label: `Page ${page} (${pageSize})` }],
  }),
  searchable: true,
  clearable: true,
};
const virtualSelectRemote: Field<Choice> = {
  name: "status",
  type: "virtual-select",
  options: [],
  loadOptions: async () => ({ options: [] }),
};
const virtualFlagRemote: Field<Choice> = {
  name: "status",
  type: "select",
  virtual: true,
  options: [],
  loadOptions: async () => ({ options: [] }),
};
const labelStringStatus = (value: string) => value.toUpperCase();
const filterStringStatus = (option: AutoSelectOption<string>, search: string) =>
  option.value.includes(search);
const stringLabelSelect: Field<Choice> = {
  name: "status",
  type: "auto-select",
  options: [],
  resolveLabel: labelStringStatus,
};
const stringFilterSelect: Field<Choice> = {
  name: "status",
  type: "auto-select",
  options: [],
  filterOption: filterStringStatus,
};
const displayTitle: Field<Choice> = {
  type: "title",
  label: "Section Title",
};
const displayDivider: Field<Choice> = {
  type: "divider",
};
// `select` takes `options`, `loadOptions`, or both
const selectRemote: Field<Choice> = {
  name: "status",
  type: "select",
  loadOptions: async ({ page }) => ({
    options: [{ value: `p-${page}`, label: `Page ${page}` }],
  }),
  selectType: "radio",
  searchable: true,
  clearable: true,
};
const selectRemoteStatic: Field<Choice> = {
  name: "status",
  type: "select",
  options: [{ value: "open", label: "Open", description: "Default" }],
  loadOptions: async () => ({ options: [] }),
};
// The options that `auto-select` accepted keep compiling on `select`.
const selectDescribed: Field<Choice> = {
  name: "status",
  type: "select",
  options: [{ value: "open", label: "Open", description: "Default" }],
};
const selectDynamic: Field<Choice> = {
  name: "status",
  type: "select",
  options: (values) => [{ value: values.created, label: "Created" }],
  resolveLabel: (value: string) => value.toUpperCase(),
};
// @ts-expect-error radio has no remote form, so it still requires options
const radioRemote: Field<Choice> = {
  name: "status",
  type: "radio",
  loadOptions: async () => ({ options: [] }),
};
const loose: import("../src").AnyField<Choice> = {
  name: "status",
  type: "select",
};
// A computed `type` must not start demanding `loadOptions`.
declare const editable: boolean;
const computedInput: Field<Choice> = {
  name: "status",
  type: editable ? "select" : "text",
  options: [{ value: "open", label: "Open" }],
};
const computedAlias: Field<Choice> = {
  name: "status",
  type: editable ? "select" : "auto-select",
  options: [{ value: "open", label: "Open" }],
};
// Rows built from data have a union `name` or `type`. TypeScript then checks them
// against every variant sharing the `type`, so no `select` variant may demand
// `loadOptions` from a field that has static options.
declare const key: "status" | "created";
const unionNameSelect: Field<Choice> = {
  name: key,
  type: "select",
  options: [{ value: "open", label: "Open" }],
};
const unionNameInput: Field<Choice> = { name: key, type: "input" };
const computedRadio: Field<Choice> = {
  name: "status",
  type: editable ? "select" : "radio",
  options: [{ value: "open", label: "Open" }],
};
declare const maybeOptions: readonly { value: string; label: string }[] | undefined;
const maybeStatic: Field<Choice> = {
  name: "status",
  type: "select",
  options: maybeOptions,
  loadOptions: async () => ({ options: [] }),
};
// @ts-expect-error options that may be undefined need loadOptions
const maybeMissing: Field<Choice> = {
  name: "status",
  type: "select",
  options: maybeOptions,
};
void unionNameSelect;
void unionNameInput;
void computedRadio;
void maybeStatic;
void maybeMissing;
// With a union `name` or `type`, a remote select also needs `options: []`.
const unionNameRemote: Field<Choice> = {
  name: key,
  type: "select",
  options: [],
  loadOptions: async () => ({ options: [] }),
};
const computedRemote: Field<Choice> = {
  name: "status",
  type: editable ? "select" : "auto-select",
  options: [],
  loadOptions: async () => ({ options: [] }),
};
void unionNameRemote;
void computedRemote;
void computedInput;
void computedAlias;
void selectRemote;
void selectRemoteStatic;
void selectDescribed;
void selectDynamic;
void radioRemote;
void choice;
void choiceMissing;
void range;
void rangeScalar;
void between;
void virtualSelect;
void autoSelectRemote;
void virtualSelectRemote;
void virtualFlagRemote;
void stringLabelSelect;
void stringFilterSelect;
void displayTitle;
void displayDivider;
void loose;

import type { AutoChatMessage, AutoChatProps } from "../src";
interface ToolMessage extends AutoChatMessage {
  result: number;
}
const chat: AutoChatProps<ToolMessage> = {
  messages: [{ id: "tool-1", role: "tool", result: 42 }],
  renderMessage: (message) => message.result,
};
// @ts-expect-error message IDs are required for stable streaming and history anchoring
const invalidChatMessage: AutoChatMessage = { role: "user", content: "hello" };
// @ts-expect-error transport-specific roles must be normalized by the host
const invalidChatRole: AutoChatMessage = { id: "x", role: "function" };
void chat;
void invalidChatMessage;
void invalidChatRole;
