# AutoSelect

[English](../../auto-select.md) | **简体中文**

支持分组数据结构（`[{ label, value, group }]`）、虚拟列表渲染以及海量分页异步加载（无限滚动）的选择器组件。

```tsx
import { AutoSelect } from "@zeroman.yang/react-auto-components";

const options = [
  { label: "Apple", value: "apple", group: "Fruits" },
  { label: "Carrot", value: "carrot", group: "Vegetables" },
  { label: "Banana", value: "banana", group: "Fruits" },
];

<AutoSelect
  options={options}
  placeholder="Choose food"
  onChange={(value, option) => console.log(value, option)}
/>;
```

在 `AutoForm` 和 `AutoSearch` 的 schema 中使用 `type: "select"`。它渲染本组件，接受 `options`、`loadOptions` 或两者。字段类型 `auto-select`、`select-v2` 与 `virtual-select` 是已弃用别名，下一个次版本移除。

横排筛选时，标签按内容分配宽度，控件所在列允许收缩。窄屏改为每行一组。

```css
.filters { display: grid; grid-template-columns: repeat(2, max-content minmax(0, 1fr)); gap: 8px; align-items: center; }
@media (max-width: 640px) { .filters { grid-template-columns: max-content minmax(0, 1fr); } }
```

## 行为与属性

| 属性 | 行为 |
| --- | --- |
| `type` | 展示与选择形态：`"select"`（默认下拉组合框）、`"checkbox"`（平铺多选框组）、`"radio"`（平铺单选框组）或 `"segment"`（分段控制器），共享同一套 `options`、分组、搜索与 `loadOptions` 异步加载逻辑。 |
| `options` | 本地选项数组（`{ label, value, group?, disabled?, description? }[]`）。带 `group` 的选项会自动按首次出现的分组顺序归类并渲染分组标题。即使同时提供 `loadOptions`，本地选项仍会在本地筛选。 |
| `loadOptions` | 异步分页加载器 `({ search, page, pageSize, offset, signal }) => Promise<{ options, hasMore?, total? }>`。默认在展开时加载（设置 `loadOnMount` 可在挂载时加载），搜索自动防抖并取消过期请求，滚动到底部自动加载下一页。 |
| `value` / `defaultValue` | 传入 `value` 即为受控模式，即使值为 `undefined` 或 `null`（单选模式）也是如此。省略 `value` 时使用 `defaultValue` 和内部状态。 |
| `multiple` | 默认 `false`。开启多选模式，支持可移除标签及 `maxTagCount` 折叠显示。 |
| `virtual` | 默认 `true`。通过 `@tanstack/react-virtual` 对分组标题与选项扁平化列表进行虚拟滚动渲染，支持万级以上选项。 |
| `pageSize` | 默认 `50`。使用 `loadOptions` 时每页请求的数据条数。 |
| `searchDebounceMs` | 使用 `loadOptions` 时默认 `250`ms，本地模式默认 `0`。 |
| `searchable` | 默认 `true`。在下拉面板中显示搜索输入框。 |
| `clearable` | 默认 `true`。有选中项时显示清除按钮。 |
| `name` / `disabled` | `name` 使选中值参与原生表单提交。禁用的选择器不可修改，其值也不会随表单提交。 |
| `selectedOptions` | 用于在远程分页尚未加载到对应数据时，预先提供已选中值的选项对象以正确展示标签。 |
| `maxTagCount` | 多选模式下最多展示的标签数量，超出部分折叠为 `+N`。 |

## 海量数据与远程加载

大型本地列表首次使用默认搜索输入非空白文本时，会缓存转为小写的标签和组名。后续搜索仍需扫描列表。纯本地模式下，清空搜索会复用未筛选的完整列表。更新标签、组名或增删选项时，请替换 `options` 数组。自定义 `filterOption` 接收原始搜索文本，不使用小写缓存。

安装 Playwright Chromium 后运行 `pnpm build && node scripts/bench-select.mjs`。基准验证 1 万和 10 万条中英文分组选项的搜索结果，单独记录首次搜索耗时，随后进行五轮操作，报告同步输入和布局耗时的中位数（毫秒）。堆内存采样包含筛选后整个页面及其数据集。

- **本地海量数据**：直接向 `options` 传入数万条分组或扁平数据，`AutoSelect` 会将分组标题和选项扁平化为单一虚拟列表，仅挂载可视区域内的 DOM 节点。请在渲染路径之外构建大型 `options`（idle 回调、Worker 或 `loadOptions`）——在导航/渲染时同步生成会在虚拟列表生效前卡住页面。
- **无分组选项**：未设置 `group` 的项仍会渲染，出现在有分组区块之前且没有分组标题。若需要更清晰的扫读体验，建议补上分组（例如 `"其他"`）。
- **远程分页加载**：传入 `loadOptions` 按需分页拉取数据。滚动接近列表底部且 `hasMore` 为 `true` 时自动加载下一页；加载失败时会显示错误信息和**重试**按钮。数据在服务端时，优先用 `loadOptions`，而不是一次性下发数万条本地选项。
- **远程搜索**：新查询等待结果时会隐藏旧查询的选项；服务端返回的结果不会再次进行本地筛选。
- **已选项标签保持**：组件内部会缓存已选中的选项（也可通过 `selectedOptions` 或 `resolveLabel` 提供），确保远程搜索或翻页后触发器中的已选文本和标签不会丢失。
