# AutoForm

[English](../../auto-form.md) | **简体中文** | [繁體中文](../zh-TW/auto-form.md) | [日本語](../ja/auto-form.md) | [한국어](../ko/auto-form.md) | [Español](../es/auto-form.md) | [Français](../fr/auto-form.md) | [Deutsch](../de/auto-form.md) | [Português (Brasil)](../pt-BR/auto-form.md) | [Русский](../ru/auto-form.md)

按 schema 渲染的表单。控件、校验和提交都在这里。`AutoSearch` 和 `AutoDialog` 内部也渲染 `AutoForm`，所以下面的回调规则对它们同样有效。

`Field<T>`（别名 `FormItem<T>`）按 `type` 做判别联合，由交互控件 `FormField<T>` 和结构化展示项 `DisplayItem<T>` 组成：

- **表单字段**：绑定值的录入控件（如 `input`、`number`、`integer`、`select`、`date`、`daterange`、`switch`、`checkbox`、`radio`、`file`）。`select` 既不给 `options` 也不给 `loadOptions`、`daterange` 配标量、标量字段上写 `match: "between"`，都是 TypeScript 错误。`select` 底层使用 `AutoSelect` 渲染，支持分组选项、虚拟滚动、搜索、清除、多选标签、切换 `selectType`（`"select"` | `"checkbox"` | `"radio"` | `"segment"`）以及异步分页 `loadOptions`（可通过 `selectedOptions` / `resolveLabel` 保持与只读回显标签）。`auto-select`、`select-v2` 与 `virtual-select` 是 `select` 的已弃用别名，下一个次版本移除（[`RAC-FIELD-DEPRECATED`](errors.md#rac-field-deprecated)）。`AnyField` 和 `unsafeField()` 是逃生舱；开发模式仍会警告。错误码见 [errors.md](errors.md)。
- **展示项**：纯展示与辅助排版项（`title`、`tip`、`button`、`append`、`divider`）。校验时自动跳过，不收集表单值。`tip` 和 `append` 支持传入 `content?: ReactNode`。

具名字段的 `tip` 在字段悬停或内部控件聚焦时显示浮层；输入框通过 `aria-describedby` 同时关联持久的帮助文本与校验错误。自定义 `render`／注册字段应将 `context.describedBy` 传给每个控件的 `aria-describedby`。字段的 `tipComponent` 优先于表单参数。展示字段 `type: "tip"` 和 `"append"` 仍直接显示内容。

优先级为：单项／字段／列参数 → 所属组件参数 → Provider 的组件默认配置（`config.tabs`、`config.form`、`config.table` 或 `config.menu`）→ 全局 `AutoConfigProvider.config.tipComponent` → 内置 `DefaultTip`。自定义组件接收 `{ content, children, placement }`（`AutoTipProps`），需保留触发元素的事件、ref 和无障碍属性。提示通过内部机制渲染；`DefaultTip` 已导出作为内置浮动兜底实现（通过 portal 显示，支持 Escape 关闭，触发元素位置不变）。

### 样式插槽（Slots）

`AutoForm` 与单个字段均支持细粒度的 `classNames` 和 `styles` 插槽：

- **`AutoForm`**：`classNames?: AutoFormClassNames`（`form`、`grid`、`root`、`label`、`control`、`input`、`tip`、`error`、`actions`、`submit`、`reset`）与 `styles?: AutoFormStyles`。
- **字段 / 展示项**：`classNames?: FieldClassNames`（`root`、`label`、`control`、`input`、`tip`、`error`）与 `styles?: FieldStyles`。

`form` 作用于外层 `<form>`，`root` 作用于各字段容器，`tip` 作用于标签旁的内联帮助标记。

## 用法

```tsx
import { AutoForm, type Field } from "@zeroman.yang/react-auto-components";
import "@zeroman.yang/react-auto-components/style.css";

type Draft = { name: string; status: string };
const fields: Field<Draft>[] = [
  { name: "name", label: "姓名", required: true },
  {
    name: "status",
    type: "select",
    label: "状态",
    options: [{ value: "open", label: "进行中" }],
  },
];

<AutoForm<Draft> fields={fields} onSubmit={async (value) => save(value)} />;
```

### 挂载前检查字段配置

可在 Node 或浏览器中使用 `analyzeFields(fields, options?)`。下例识别拼错的查询键 `titel`，并让 CI 检查失败。

```ts
import { analyzeFields } from "@zeroman.yang/react-auto-components";

const diagnostics = analyzeFields(
  [{ name: "keyword", search: { searchFields: ["title", "titel"] } }],
  { searchKeys: ["title", "owner"] },
);
for (const issue of diagnostics) console.log(issue.index, issue.message);
if (diagnostics.some(issue => issue.severity === "error")) process.exitCode = 1;
```

函数按输入顺序返回全部诊断，不打印日志，也不调用字段回调。每项包含从零开始的 `index`、可选的 `name`、`severity`、`code`、`problem`、`fix` 和格式化后的 `message`。缺少选项和使用已弃用类型时报告警告，其余检查报告错误。

传入 `values` 可检查样本记录的范围值，`components` 用于提供实际生效的控件注册表，`searchKeys` 用于指定传输映射前允许查询的行字段。省略注册表或查询键列表会跳过对应的引用检查。显式空搜索目标列表始终会被报告。详见[字段诊断](errors.md#rac-field-options)。函数内部的动态依赖仍需运行时测试。此 API 接受字段描述对象，不校验任意 JSON。

## 行为与属性

| 属性                        | 行为                                                                                                                                                                                   |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fields`                    | `readonly Field<T>[]`。不写 `type` 就是文本框。`name` 重复会在挂载时抛 `RAC-FIELD-DUPLICATE`。                                                                                         |
| `value`                     | 受控值。与内部状态不同时，表单会抄过来并清空错误。父组件不理 `onChange`，输入会弹回。                                                                                                  |
| `defaultValue`              | 非受控初值，也是重置目标。字段自己的 `defaultValue` 补上省略或值为 `undefined` 的键。普通对象、数组、日期、Map、Set 和正则表达式会复制；`File`、`Blob`、函数及其他类实例保留引用身份。 |
| `draftKey`                  | 卸载后从 `${namespace}:form-draft:${draftKey}` 恢复编辑内容。已存草稿优先于打开时的受控／非受控初值。只有与当前干净值（打开值、重置或提交目标、受控方推送的值）不同的编辑才会保存，因此从未编辑的表单不会写入。成功提交、重置或改回干净值时，仅删除内容仍匹配的草稿。旧提交延迟完成时，会保留后续编辑及存储中已变化的草稿。受控表单恢复草稿时会通过 `onChange` 通知一次，使 `value` 跟上。键在实例内固定：按记录给表单加 `key`（`key={recordId}`），不要原地修改 `draftKey`（`RAC-FORM-DRAFT-KEY`）。 |
| `draftVersion`              | 字符串或数字，默认 `1`。schema 或记录格式变化时修改它，使旧草稿失效。 |
| `draftStorage`              | 浏览器 `"session"`（默认）或 `"local"` 存储。存储被禁用、配额超限或 JSON 损坏时，表单仍在内存中工作。 |
| `onChange`                  | 每次接受的修改都会调用，包括字段 `onChange` 返回的补丁。                                                                                                                               |
| `onSubmit(value)`           | 只在校验通过后调用。resolve 即结束。**reject 或 throw：值保留，操作区下方显示 `error.message`，不会重置。**                                                                            |
| `onReset`                   | 点重置或调用 `handle.reset()` 之后触发。                                                                                                                                               |
| `disabled`                  | 禁止编辑和提交。默认 `false`。                                                                                                                                                         |
| `readOnly`                  | 只显示值，不渲染输入框。默认 `false`。                                                                                                                                                 |
| `columns`                   | 栅格列数。默认 `2`。`span` 不会超过它。`lineBreak` 独占一行。                                                                                                                          |
| `beforeFields`, `afterFields` | 主网格字段前后的 React 节点，每个直接子元素占一个网格单元。由调用方管理其值，不参与校验、重置或查询生成。 |
| `actions`                   | 内置提交和重置。默认 `true`。父组件自己画按钮时设为 `false`（搜索和弹窗就是这样）。                                                                                                    |
| `submitLabel`、`resetLabel` | 替换内置文案。默认文案经 `config.t` 翻译。                                                                                                                                             |
| 标签                        | `labelPosition` 默认 `"top"`。`labelWidth` 默认 `"auto"`（测量后，最多占字段宽度的 45%）。`size` 和 `density` 回落到 `AutoConfigProvider`。                                            |

### 大型表单

编辑时保持字段定义和布局对象的引用稳定，配置发生变化时再替换。AutoForm 仅写入发生变化的值，包括字段回调返回的联动更新，仍向 `onChange` 提供完整快照。未变化的内置控件可以跳过渲染。自定义渲染器、注册控件、操作按钮和动态选项函数可能读取其他字段，因此会收到更新后的快照。

安装 Playwright Chromium 后运行 `pnpm build && node scripts/bench-form.mjs`。基准编辑一个预填字段，联动更新第二个字段，并检查另一字段的禁用状态。分别测量 100、500 和 1000 个字段的表单，每组预热两次后取五次中位数。`notifyMs` 表示触发变更回调前的耗时，`syncMs` 包含 React 同步提交和布局，`tipRenders` 统计字段提示组件的渲染次数。耗时不含浏览器绘制和网络请求。

## 回调抛错之后

| 回调                                       | 结果                                                                                            |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `onSubmit`                                 | 被捕获。草稿保留。显示消息。不重置。                                                            |
| 字段 `rules`                               | 按字段捕获。抛出的消息变成该字段的错误。后面的规则不再跑。                                      |
| 字段 `onChange`                            | 不捕获。表单仍是上一次的值，这次按键不会写入。                                                  |
| `upload`                                   | 拒绝后，错误显示在文件框下面，不写入值。`reset()` 会 abort `AbortSignal`，迟到的结果被丢掉。    |
| 上传未完成就提交                           | `validate()` 返回 `false`，并显示「请等待上传」的内置文案。不会调用 `onSubmit`。                |
| `hidden`、`disabled` 或 `canAccess` 不通过 | 该字段不参与校验，即使 `required`。                                                             |
| `required` 为空                            | `undefined`、`null`、`""` 或空数组会挡住提交。文案是 `"{label} is required"`，再走 `config.t`。 |

必填的 `daterange` / `datetimerange` 必须有两个非空端点；非必填区间允许单边范围。受控值中的无关字段更新不会中止上传；替换上传字段值、显式重置或卸载会取消上传，并丢弃迟到结果。

`handle.validate()` resolve `true` 或 `false`，不抛错。`handle.reset()` 清错误和上传状态。

## 前置条件

入口引入一次 `style.css`。开发模式读不到 `--auto-text` 时警告 `RAC-CSS-MISSING`。`AutoConfigProvider` 可选，用来提供标签布局、尺寸、密度、`t`、`canAccess` 和存储。它不提供弹窗。
