# AutoForm

**English** | [简体中文](i18n/zh-CN/auto-form.md) | [繁體中文](i18n/zh-TW/auto-form.md) | [日本語](i18n/ja/auto-form.md) | [한국어](i18n/ko/auto-form.md) | [Español](i18n/es/auto-form.md) | [Français](i18n/fr/auto-form.md) | [Deutsch](i18n/de/auto-form.md) | [Português (Brasil)](i18n/pt-BR/auto-form.md) | [Русский](i18n/ru/auto-form.md)

Schema form. Field widgets, validation, and submit live here. `AutoSearch` and `AutoDialog` render an `AutoForm` internally, so the callback rules below apply to them too.

`Field<T>` (aliased as `FormItem<T>`) is a discriminated union on `type`, composed of interactive `FormField<T>` and structural `DisplayItem<T>`:

- **Form fields**: Value-bound controls (e.g. `input`, `number`, `integer`, `select`, `date`, `daterange`, `switch`, `checkbox`, `radio`, `file`). `select` with neither `options` nor `loadOptions`, a scalar on `daterange`, and `match: "between"` on a scalar model field are TypeScript errors. `select` renders `AutoSelect` with grouped options, virtualization, search, clearable, multi-select tags, optional `selectType` (`"select"` | `"checkbox"` | `"radio"` | `"segment"`), and optional async `loadOptions` (`selectedOptions` / `resolveLabel` for label preservation and `readOnly` display). `auto-select`, `select-v2`, and `virtual-select` are deprecated aliases of `select`, removed in the next minor release ([`RAC-FIELD-DEPRECATED`](errors.md#rac-field-deprecated)).
- **Display items**: Non-input presentational items (`title`, `tip`, `button`, `append`, `divider`). They are skipped during validation and do not contribute to form values. `tip` and `append` accept `content?: ReactNode`.

`component` is a key in `AutoConfigProvider` `config.fields`, used when `render` is absent. The field wrapper has `data-testid="rac-field-{name}"`. Submit is `rac-submit` and reset is `rac-reset`. See [llms.txt](../llms.txt).

Named fields show `tip` when the field is hovered or a control inside it is focused. Controls reference persistent help text through `aria-describedby`, together with any validation error. Custom `render`/registered fields should apply `context.describedBy` to each control's `aria-describedby`. Field `tipComponent` overrides the form component. Display fields `type: "tip"` and `"append"` retain their inline content.

Resolution order is the item/field/column parameter, the owning component parameter, provider component defaults (`config.tabs`, `config.form`, `config.table`, or `config.menu`), shared `AutoConfigProvider.config.tipComponent`, then built-in `DefaultTip`. Custom components receive `{ content, children, placement }` (`AutoTipProps`) and must preserve the trigger events, ref and accessibility props. Tooltips are rendered through internal integration; `DefaultTip` is exported as the built-in floating fallback (uses a portal, supports Escape, and keeps the trigger in place).

### Styling Slots

Both `AutoForm` and individual fields support slot-level `classNames` and `styles`:

- **`AutoForm`**: `classNames?: AutoFormClassNames` (`form`, `grid`, `root`, `label`, `control`, `input`, `tip`, `error`, `actions`, `submit`, `reset`) and `styles?: AutoFormStyles`.
- **Field / Item**: `classNames?: FieldClassNames` (`root`, `label`, `control`, `input`, `tip`, `error`) and `styles?: FieldStyles`.

`form` styles the outer `<form>`; `root` styles each field wrapper. `tip` styles the inline help marker next to the label.

## Usage

```tsx
import { AutoForm, type Field } from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";

type Draft = { name: string; status: string };
const fields: Field<Draft>[] = [
  { name: "name", label: "Name", required: true },
  {
    name: "status",
    type: "select",
    label: "Status",
    options: [{ value: "open", label: "Open" }],
  },
];

<AutoForm<Draft> fields={fields} onSubmit={async (value) => save(value)} />;
```

### Check field schemas before mounting

Use `analyzeFields(fields, options?)` in Node or the browser. The example flags the misspelled query key `titel` and fails a CI check.

```ts
import { analyzeFields } from "@zeroman.yang/react-auto-components";

const diagnostics = analyzeFields(
  [{ name: "keyword", search: { searchFields: ["title", "titel"] } }],
  { searchKeys: ["title", "owner"] },
);
for (const issue of diagnostics) console.log(issue.index, issue.message);
if (diagnostics.some(issue => issue.severity === "error")) process.exitCode = 1;
```

The function returns all diagnostics in input order without logging or invoking field callbacks. Each has a zero-based `index`, optional `name`, `severity`, `code`, `problem`, `fix` and formatted `message`. Missing options and deprecated types are warnings. The remaining checks report errors.

Pass `values` to check a sample record against range contracts, `components` for the effective widget registry, and `searchKeys` for the allowed row keys before transport mapping. Omit the registry or key list to skip those lookups. Explicitly empty search targets are always diagnosed. See [field diagnostics](errors.md#rac-field-options). Dynamic dependencies inside functions still require runtime tests. This API expects field descriptors, not arbitrary JSON.

## Behavior and props

| Prop                        | Behavior                                                                                                                                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fields`                    | `readonly Field<T>[]`. Omitted `type` is a text input. Duplicate `name` throws `RAC-FIELD-DUPLICATE` while mounting.                                                                                                                                         |
| `value`                     | Controlled value. When it differs from internal state the form copies it and clears errors. If the parent ignores `onChange`, the input snaps back.                                                                                                          |
| `defaultValue`              | Uncontrolled seed and the reset target. Field `defaultValue` fills omitted or `undefined` keys. Mutable data (plain objects, arrays, dates, maps, sets, regular expressions) is copied; `File`, `Blob`, functions and other class instances retain identity. |
| `draftKey`                  | Restores edits after unmount from `${namespace}:form-draft:${draftKey}`. A saved draft wins over the opening controlled/uncontrolled values. Only edits that differ from the current clean values (opening value, reset or submit target, or a value pushed by a controlled owner) are saved, so a form that was never edited writes nothing. Successful submit, reset, and reverting to clean values remove the matching stored draft. A late submission leaves later edits and a different stored draft intact. A controlled form reports the restored draft once through `onChange` so `value` catches up. Fix the key for the instance: key the form per record (`key={recordId}`) instead of changing `draftKey` in place (`RAC-FORM-DRAFT-KEY`). |
| `draftVersion`              | String or number, default `1`. Change it to invalidate drafts from an older schema or record format. |
| `draftStorage`              | `"session"` (default) or `"local"` browser storage. Storage denial, quota errors, and corrupt JSON leave the form working in memory. |
| `onChange`                  | Called after every accepted edit, including patches from a field `onChange`.                                                                                                                                                                                 |
| `onSubmit(value)`           | Called only after validation passes. Resolve to finish. **Reject or throw: values stay, `error.message` is shown under the actions, the form does not reset.**                                                                                               |
| `onReset`                   | Called after the reset button or `handle.reset()`.                                                                                                                                                                                                           |
| `disabled`                  | Blocks edits and submit. Default `false`.                                                                                                                                                                                                                    |
| `readOnly`                  | Renders values without inputs. Default `false`.                                                                                                                                                                                                              |
| `columns`                   | Grid columns. Default `2`. `span` is clamped to this. `lineBreak` starts a full-width row.                                                                                                                                                                   |
| `beforeFields`, `afterFields` | React nodes placed before and after the fields in the main grid. Each direct element occupies a grid cell. Manage their values separately. They do not participate in validation, reset or query generation. |
| `actions`                   | Built-in submit and reset. Default `true`. Set `false` when the parent draws the buttons (search and dialog do this).                                                                                                                                        |
| `submitLabel`, `resetLabel` | Replace the built-in labels. The defaults are translated through `config.t`.                                                                                                                                                                                 |
| Label props                 | `labelPosition` default `"top"`. `labelWidth` default `"auto"` (measured, capped at 45% of the field). `size` and `density` fall back to `AutoConfigProvider`.                                                                                               |

### Large forms

Keep field definitions and layout objects stable between edits. Replace them when their configuration changes. AutoForm writes changed values, including patches from field callbacks, and still supplies the complete snapshot to `onChange`. Unchanged built-in controls can skip rendering. Custom renderers, registered widgets, actions and dynamic option functions can read other fields, so they receive updated snapshots.

Run `pnpm build && node scripts/bench-form.mjs` with Playwright Chromium installed. The benchmark edits one prefilled field, patches a second and checks a dependent disabled state. It reports five-sample medians after two warmups for 100, 500 and 1,000 fields. `notifyMs` measures time to the change callback, `syncMs` includes the synchronous React commit and layout, and `tipRenders` counts field tip wrapper renders. These timings exclude browser paint and network work.

## When a callback throws

| Callback                                    | Result                                                                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `onSubmit`                                  | Caught. Draft kept. Message shown. No reset.                                                                                   |
| Field `rules`                               | Caught per field. The thrown message becomes that field's error. Later rules are skipped.                                      |
| Field `onChange`                            | Not caught. The previous form value stays; the keystroke is not committed.                                                     |
| `upload`                                    | Rejection is shown under the file input and nothing is stored. `reset()` aborts the `AbortSignal` and drops a late result.     |
| Submit while an upload is in flight         | `validate()` returns `false` and shows the built-in "wait for the upload" text. `onSubmit` is not called.                      |
| `hidden`, `disabled`, or failed `canAccess` | That field is not validated, even if `required`.                                                                               |
| `required` empty                            | `undefined`, `null`, `""`, or an empty array blocks submit. The message is `"{label} is required"`, passed through `config.t`. |

Required `daterange` / `datetimerange` fields need two nonempty endpoints; an open-ended range is valid only when the field is optional. Updating an unrelated controlled value preserves an ongoing upload. Replacing the upload value, explicit reset, and unmount cancel that upload and discard late results.

`handle.validate()` resolves `true` or `false`. It does not throw. `handle.reset()` clears errors and upload state.

## Preconditions

Import `style.css` once. In development a missing `--auto-text` warns `RAC-CSS-MISSING`. `AutoConfigProvider` is optional. It supplies label layout, size, density, `t`, `canAccess`, and storage. It does not provide dialogs.
