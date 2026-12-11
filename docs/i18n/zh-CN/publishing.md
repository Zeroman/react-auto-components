# GitHub 与 npm 发布指南

[English](../../publishing.md) | **简体中文** | [繁體中文](../zh-TW/publishing.md) | [日本語](../ja/publishing.md) | [한국어](../ko/publishing.md) | [Español](../es/publishing.md) | [Français](../fr/publishing.md) | [Deutsch](../de/publishing.md) | [Português (Brasil)](../pt-BR/publishing.md) | [Русский](../ru/publishing.md)

## 账号与包名

GitHub 仓库为 `Zeroman/react-auto-components`。npm 账号是 `zeroman.yang`。`@zeroman` scope 属于另一个 npm 用户，因此包名为 `@zeroman.yang/react-auto-components`。

1. 打开 [npm 注册页](https://www.npmjs.com/signup)，填写用户名、邮箱、密码，并自行阅读和接受服务条款。
2. 验证注册邮件。npm 文档说明发布前必须验证邮箱，发布账号的邮箱会出现在包元数据中；请选择适合公开维护用途的邮箱。
3. 在账号设置启用二步验证并保存恢复信息。密码、验证码、恢复码和 token 不写入仓库或聊天。
4. 在终端执行 `npm login --registry=https://registry.npmjs.org/`，按浏览器提示登录；执行 `npm whoami --registry=https://registry.npmjs.org/` 确认用户名。
5. 推荐个人 scope：`@<npm-username>/react-auto-components`。若使用组织 scope，先确认组织成员权限。

最终包名确定后，同步根目录 `package.json` 的 name、各语言 README 中的 import、消费项目依赖和源码/测试 import，再运行 `pnpm prepare:test-project` 刷新测试项目 lockfile。打包脚本会从根目录 package.json 读取包名并生成 tarball 名称。

官方说明：[账号注册](https://docs.npmjs.com/creating-a-new-npm-user-account/)、[公开 scoped 包](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/)、[二步验证](https://docs.npmjs.com/about-two-factor-authentication/)。

## 发布前验证

从仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm prepare:test-project
pnpm --dir test-project build
pnpm exec playwright install chromium
pnpm test:e2e
npm pack --dry-run
```

`prepack` 自动构建 JS、CSS 与声明；`prepublishOnly` 执行类型检查和单元测试。npm 包包含 dist、各语言 README、组件指南与错误码文档及其翻译、迁移指南、`llms.txt`、LICENSE 及 package.json——与 package.json 的 `files` 白名单完全一致；确认没有凭据、本地日志或测试产物。README 的其他仓库文档链接可通过 GitHub 查看。

`test-project` 通过内容哈希 tarball 验证真实公开入口，新克隆不要直接在该目录运行 install，应先从根目录运行 `pnpm prepare:test-project`。准备命令会更新消费项目的本地依赖与 lockfile。

## 首次发布

账号、最终包名、许可证和上述验证完成后：

```sh
npm whoami --registry=https://registry.npmjs.org/
npm publish --access public --registry=https://registry.npmjs.org/
```

发布时在 npm 提示中完成验证。发布后使用最终包名运行 `npm view <包名> version`，并在全新消费项目安装验证。首次发布成功后，移除各语言 README 的“首次发布准备中”提示并添加安装命令。

每次发布前同步两个包的版本、DevTools 的组件 peer 依赖，以及英文和启用语言的 CHANGELOG。暂停语言保持冻结，不应在发布时重新生成其快照；不要尝试覆盖已发布版本。推送与 `package.json` 版本一致的 `v*` tag，例如版本 `0.2.0` 时推送 `v0.2.0`。这会运行 `.github/workflows/publish.yml` 并发布到 npm。

## 自动发布

[npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) 将 `@zeroman.yang/react-auto-components` 绑定到 GitHub 仓库 `Zeroman/react-auto-components` 与 workflow 文件 `publish.yml`。该 workflow 使用 GitHub 托管 runner 和 OIDC `id-token: write`，无需长期 npm token。要求 Node >=22.14.0、npm CLI >=11.5.1。tag、`package.json` 版本和被测提交必须一致。

tag 触发的 workflow 会在 tag 上自行运行验证矩阵，而不复用 main 上的 CI 结论：main 的 CI 只跑 Chromium，因此被 tag 提交上的绿色 check-run 并不能证明 Firefox 与 WebKit。`verify` job 在 tag 提交上执行类型检查、lint、单元测试、tarball 消费构建，以及 `chromium`/`firefox`/`webkit` 全矩阵；全部通过后才运行两个发布 job。验证失败即阻断发布，重推 tag 会重跑矩阵。

`scripts/publish-packages.mjs` 先发布组件包，再发布 DevTools；npm 已存在的版本会跳过，因此部分完成的发布可以续跑。每个包都需要独立的 npm 发布权限或 Trusted Publisher；组件包的配置不会自动授权新的 DevTools 包。`./run.sh release` 同步更新两个版本，并只维护启用的语言。

随后 `release` job 回读 registry，两个包都必须报告 tag 版本，否则失败——这样“npm 已接受但 registry 不完整”的情况（如 DevTools 0.8.0）不会再静默通过。它用 `docs/CHANGELOG.md` 中 `## <版本>` 一节创建该 tag 的 GitHub release；打 tag 前必须写好这一节，缺了 `scripts/release-notes.mjs` 会直接报错。已存在的 release 不会被覆盖，因此重推 tag 是安全的。

GitHub Actions CI 执行锁文件安装、类型检查、单元测试、真实 tarball 消费构建和 Chromium 测试。分支保护可将 CI 设为合并要求；有外部贡献后再按维护需要配置。
