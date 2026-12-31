# 贡献指南

[English](../../../.github/CONTRIBUTING.md) | **简体中文**

欢迎通过 Issue 提供可复现问题或需求，通过 Pull Request 提交改进。

## 本地开发

需要 Node.js >=22.12.0、pnpm 12.5.1；版本由 package.json 的 packageManager 固定。

```sh
pnpm install --frozen-lockfile
pnpm prepare:test-project
pnpm --dir test-project dev
```

消费项目从真实 tarball 安装组件库。修改库后重新运行 `pnpm prepare:test-project`，不要改成源码 alias，也不要提交 artifacts、node_modules 或运行日志。

## 验证

```sh
pnpm typecheck
pnpm test
pnpm prepare:test-project
pnpm --dir test-project build
pnpm exec playwright install chromium
pnpm test:e2e
```

CI 在 Linux 上执行以上验证。浏览器测试自动使用 4174 端口，日常演示使用 4173 端口。

## 目录

- `src/components`：七个组件及其公共类型。
- `src/core`：配置、Provider、查询和共享类型。
- `src/adapters`：可选 XLSX 适配器。
- `src/styles`：显式导入的组件样式。
- `tests`：单元测试和类型负例。
- `test-project`：独立包消费项目及 Chromium 交互测试。
- `scripts`：打包与消费项目准备脚本。

## 提交 Pull Request

描述问题、改动后的行为和实际执行的验证。修复组件缺陷时补充能重现问题的回归测试；公共 API 或使用方式变化同步更新 README。保持改动聚焦，避免无关的全量格式化。

遵循现有 TypeScript 严格类型和代码风格。库保持 React 19 peer dependency，样式通过独立入口导入，XLSX 不进入主入口。贡献按本仓库 MIT 许可证提供。

## 文档翻译

英文文档使用其默认文件名。简体中文是唯一维护的译文，存放在 `docs/i18n/zh-CN/` 目录下，例如 `docs/i18n/zh-CN/migration.md`。两个语言版本应保持相同的章节、示例、技术含义和发布状态。保留公共标识符和命令参数。更新文档时，请同步更新其译文，并保持语言切换链接以及相关文档链接的一致性。

## 翻译检查

提交文档改动前运行 `pnpm check:docs`（或 `node scripts/check-docs-i18n.mjs`）。CI 执行同一项检查，无需额外依赖。它将英文的 README、变更记录、错误码文档、迁移指南、DevTools 指南和十份 `auto-*.md` 指南与各自的简体中文译文进行比较（共 15 份译文）。

源文档或译文缺失、`RAC-*` 错误码集合不一致时检查失败。请翻译触发条件和修复方法，不要只保留错误码。标题层级顺序以及每个竖线分隔的 Markdown 表格的正文行数只产生不阻断的警告，因为译文可以合理地调整内容组织。围栏代码示例不计入结构统计，但其中的错误码仍会计入。该检查只用于发现内容偏移，不能保证译文完整或准确。

需要检查的文档列在 `scripts/check-docs-i18n.mjs` 顶部，翻译语言列在 `locales.config.json` 中；新增指南或语言时请更新它们。已有的结构差异会照常报告，没有基线或忽略列表。
