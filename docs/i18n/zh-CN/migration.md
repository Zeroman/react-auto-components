# 组件接入指南

[English](../../migration.md) | **简体中文** | [繁體中文](../zh-TW/migration.md) | [日本語](../ja/migration.md) | [한국어](../ko/migration.md) | [Español](../es/migration.md) | [Français](../fr/migration.md) | [Deutsch](../de/migration.md) | [Português (Brasil)](../pt-BR/migration.md) | [Русский](../ru/migration.md)

通过 React 泛型、回调和 Provider 来配置组件。下表将常见的应用需求映射到对应的公开 API 与可运行示例。

| 原场景                  | React 接口                                               | 可运行示例/测试                                                         |
| ----------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------- |
| 表单字段与 v-model      | `fields: Field<T>[]`、`value/onChange` 或 `defaultValue` | `test-project/src/examples/FormDemo.tsx` 表单页；`tests/form*.test.tsx` |
| 插槽、追加内容          | 字段 `render`、列 `render/header`、ReactNode             | 表单/表格页                                                             |
| 表单实例操作            | `ref.validate/reset/getValues/setValue/focus`            | `tests/form.test.tsx`                                                   |
| 搜索、关联条件、RSQL    | `buildQuery`、`matchesQuery`、`serializeRsql`            | 搜索页；`tests/query.test.ts`                                           |
| 表格本地/接口数据       | `data` 或 `dataSource(query,{signal})`，二选一           | 表格页；`tests/table.test.tsx`                                          |
| 布局/筛选/排序/导出方案 | 设置弹窗中的独立方案，`versions` 分别失效                | 表格页；`tests/table-settings.test.ts`                                  |
| 树、详情、汇总、合并    | `getChildren/renderExpanded`、列 `summary/merge`         | 树形与展开场景；`tests/table-advanced.test.tsx`                         |
| 新增、修改、删除        | `formFields` 与 `onAdd/onEdit/onDelete`                  | 浏览器 CRUD 用例                                                        |
| 命令式弹窗              | `AutoDialogProvider` + `useAutoDialog().open()`          | 弹窗页；`tests/dialog.test.tsx`                                         |
| 标签及嵌套标签          | `AutoTabs` items、value/onChange、keepMounted            | 标签页；`tests/tabs.test.tsx`                                           |
| 聊天消息列表与会话界面  | `AutoChat`、`messages`、`onSend`、`renderMessage`        | `test-project/src/examples/Chat*.tsx` 聊天页面；`tests/chat.test.tsx`   |

## 字段类型

`input/email/textarea/integer/float/percentage/progress/switch/select/radio/checkbox/cascader/autocomplete/date/datetime/daterange/datetimerange/upload/text/title/tip/button/append/custom`。

`select` 使用虚拟选项，接受 `options`、`loadOptions` 或两者；范围日期使用两个有独立标签的原生输入；日期值通过 `dateValue` 选择字符串或时间戳。数字输入允许编辑中间态，提交时应使用字段规则验证业务约束。`rules` 支持异步校验，隐藏字段跳过校验。选项保留数字/布尔值，不强制转字符串。

```tsx
const fields: Field<User>[] = [
  { name: "name", label: "姓名", required: true },
  {
    name: "note",
    label: "备注",
    hidden: (values) => !values.enabled,
    render: ({ value, onChange, disabled }) => (
      <textarea
        disabled={disabled}
        value={String(value ?? "")}
        onChange={(event) => onChange(event.target.value)}
      />
    ),
  },
];
```

完整参数以导出的 TypeScript 类型为准。`Field<T>` 绑定 T 的实际键；标题、提示等结构项无需绑定数据属性。

## 服务端数据源

```tsx
const dataSource: DataSource<User> = async (query, { signal }) => {
  const response = await fetch("/api/users/search", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(query),
  });
  if (!response.ok) throw new Error("加载失败");
  return response.json(); // { rows: User[], total: number }
};
```

页码从 0 开始；`sort` 是多字段顺序数组，`filter` 是结构化查询树。组件取消旧请求，并阻止晚到结果覆盖新查询。业务条件在数据源闭包外变化时调用表格 `ref.refresh()`；保持数据源函数稳定可避免不必要请求。RSQL 适配仅用于后端协议需要时，不执行查询字符串。

## 业务上传与持久化

字段 `upload(files, signal)` 返回业务保存后的字段值，组件展示上传失败；上传 URL、鉴权与对象存储策略由调用方提供。

```tsx
<AutoConfigProvider
  config={{
    namespace: "tenant-admin",
    canAccess: (access) =>
      !access.permissions?.length ||
      access.permissions.every((p) => myPermissions.includes(p)),
    settings: {
      load: (key) => api.loadTableSettings(key),
      save: (key, settings) => api.saveTableSettings(key, settings),
    },
    notify: (message, level) => showToast(message, level),
  }}
>
  {children}
</AutoConfigProvider>
```

本地更改会立即生效；远程保存按串行方式执行，失败后可选择重试。当更改持久化设置的格式时，请使用新的表格 id 或版本号，以避免加载不兼容的设置。

## 0.10.0 之后的 `select` 类型变化

`select` 字段现在可以只用 `loadOptions` 而不写 `options`。因此，两类在 0.10.0 下能编译的 TypeScript 代码需要修改。运行时行为不变。

- 把字段收窄到 `type: "select"` 之后，`options` 不再保证存在。读取时请给默认值：

```ts
if ("type" in field && field.type === "select") {
  const options: readonly Option[] =
    typeof field.options === "function"
      ? field.options(values)
      : (field.options ?? []);
}
```

- 计算得出的 `type` 如果混合了 `"select"` 和没有 `options` 属性的类型（例如 `switch`、`textarea`、`integer`、`date`、`upload` 或 `custom`），TypeScript 不再接受同时传入 `options`。`Field<T>` 和列的 `formField` 都是如此。请为每种类型单独写一个对象：

```ts
// 修改前
const before: Field<User> = { name: "note", type: hasPresets ? "select" : "textarea", options: presets };

// 修改后
const after: Field<User> = hasPresets
  ? { name: "note", type: "select", options: presets }
  : { name: "note", type: "textarea" };
```

## 已弃用，下一个次版本移除

- 主入口的 `createZmApiDataSource`、`serializeZmApiRsql`、`ZmApiDataSourceOptions`、`ZmApiRsqlOptions` 与 `ZmApiRsqlFieldType`：请从 `@zeroman.yang/react-auto-components/zm-api` 导入。
- 按错误码 `invalid_rsql` 显示「清除筛选」：请在错误上设置 `invalidQuery: true`。`createZmApiDataSource` 已经这样做。连接 `zm_api` 的 REST 数据源和自定义数据源需要自行设置：

```ts
import {
  createRestDataSource,
  parseApiProblem,
} from "@zeroman.yang/react-auto-components";

createRestDataSource<User>({
  url: "/users/page",
  parseError: async (response) => {
    const error = await parseApiProblem(response);
    return Object.assign(error, { invalidQuery: error.errorCode === "invalid_rsql" });
  },
});
```

- 字段类型 `auto-select`、`select-v2` 与 `virtual-select`：改用 `type: "select"`。渲染的控件和接受的属性相同。如果 `name` 或 `type` 是计算得出的联合类型（例如由数据生成的字段），TypeScript 还会要求远程 select 提供 `options`：在 `loadOptions` 旁传 `options: []`。
- `AutoTable` 的 `toolbar` 属性：把内容移到 `actions`，两者渲染在同一位置。如果两者都传了，把 `toolbar` 的内容放在 `actions` 内容之后即可保持顺序。

## 0.10.0 之后移除项

- `AutoTabs` 的 `extra`，0.5.2 起已弃用。把同样的内容传给 `actions`；要保持原有顺序，放在其他操作之后。

## 0.2.0 移除项

- 字段上的顶层搜索属性（`match`、`ignoreCase`、`includeNull`、`searchFields`、`more`）——改在 `field.search`（`SearchConfig`）上指定。
- `AutoSearchPanel` / `AutoSearchPanelProps` —— 使用 `AutoSearch` / `AutoSearchProps`。
- `AutoNavigationProvider` 的 `hashSync` —— 传 `history={createHashHistory()}`。
- `tip`/`append` 展示项上的 `tip` —— 使用 `content`。

## 0.4.0 移除项

- `AutoTip` 组件不再公开导出——提示改由内部机制渲染。通过 `tipComponent` 自定义（自定义组件接收 `{ content, children, placement }`（`AutoTipProps`），需保留触发元素的事件、ref 和无障碍属性），或使用仍导出的内置兜底 `DefaultTip`。

## 自动聚焦

`AutoTabs` 和 `useAutoTabsWorkspace` 不再管理编辑器焦点。从标签项、标签页属性、workspace 选项和页面声明中移除 `restoreFocus`、`focusTarget` 与 `autoFocusMode`。`TabFocusTarget` 已移除，单独使用 `data-autofocus` 不再有特殊行为。

用 `<AutoFocus>` 包裹所需入口，或用 `<AutoFocus target="textarea">` 包裹面板内容。保留已有标记时可使用 `<AutoFocus target="[data-autofocus]">`。编辑器暴露可聚焦 DOM 元素时，可以通过 `target` 传入 DOM ref。条件启用逻辑移至 `<AutoFocus disabled={...}>`。

不再恢复历史焦点或提供仅鼠标模式，所有选择方式统一依据可见性处理。未使用 AutoFocus 时，标签页不主动将焦点移入面板。顺序和可见性规则参见 [AutoFocus](auto-focus.md)。

方向键仅在标签之间移动焦点，不切换面板。点击标签或按 Enter/空格才会激活对应面板。
