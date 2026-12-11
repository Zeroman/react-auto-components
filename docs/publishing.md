# Publishing to GitHub and npm

**English** | [简体中文](i18n/zh-CN/publishing.md) | [繁體中文](i18n/zh-TW/publishing.md) | [日本語](i18n/ja/publishing.md) | [한국어](i18n/ko/publishing.md) | [Español](i18n/es/publishing.md) | [Français](i18n/fr/publishing.md) | [Deutsch](i18n/de/publishing.md) | [Português (Brasil)](i18n/pt-BR/publishing.md) | [Русский](i18n/ru/publishing.md)

## Accounts and package name

The GitHub repository is `Zeroman/react-auto-components`. The npm account is `zeroman.yang`. The `@zeroman` scope belongs to another npm user, so the package name is `@zeroman.yang/react-auto-components`.

1. Open the [npm signup page](https://www.npmjs.com/signup), enter a username, email, and password, and personally review and accept the terms.
2. Verify the registration email. npm requires a verified email before publishing; publisher email addresses appear in package metadata, so choose an address suitable for public maintenance.
3. Enable two-factor authentication in account settings and save recovery information. Never place passwords, verification codes, recovery codes, or tokens in the repository or chat.
4. Run `npm login --registry=https://registry.npmjs.org/` and follow the browser prompts. Confirm the account with `npm whoami --registry=https://registry.npmjs.org/`.
5. A personal scope such as `@<npm-username>/react-auto-components` is recommended. For an organization scope, verify membership and publishing permissions first.

Once the name is final, update the root package.json name, imports in every README translation, consumer dependencies, and source/test imports. Then run `pnpm prepare:test-project` to refresh the consumer lockfile. The packaging script derives tarball names from the root package.json.

Official documentation: [account registration](https://docs.npmjs.com/creating-a-new-npm-user-account/), [public scoped packages](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/), and [two-factor authentication](https://docs.npmjs.com/about-two-factor-authentication/).

## Pre-release verification

Run from the repository root:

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

`prepack` builds JavaScript, CSS, and declarations automatically; `prepublishOnly` runs type checks and unit tests. The npm package contains dist, the README, component-guide and error-code docs with their translations, the migration guides, `llms.txt`, LICENSE, and package.json — exactly the `files` whitelist in package.json. Check that credentials, local logs, and test output are excluded. Other repository documentation is linked on GitHub.

`test-project` validates real public entry points through a content-hashed tarball. On a fresh clone, run `pnpm prepare:test-project` from the root before installing in that directory. The preparation command updates the consumer's local dependency and lockfile.

## First release

After account setup, the final package name, the license, and the checks above are complete:

```sh
npm whoami --registry=https://registry.npmjs.org/
npm publish --access public --registry=https://registry.npmjs.org/
```

Complete any verification requested by npm. After publishing, run `npm view <package-name> version` using the final name, then install and verify it in a fresh consumer project. Remove the first-release preparation notice from every README translation and add installation instructions after the first release succeeds.

Update both package versions, the DevTools component peer dependency, and the English + active-locale CHANGELOGs before each release. Paused locales remain frozen; do not regenerate their snapshot as part of a release. Do not try to overwrite a published version. Push a `v*` tag whose name matches `package.json`, for example `v0.2.0` when the version is `0.2.0`. That runs `.github/workflows/publish.yml` and publishes to npm.

## Automated releases

[npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) binds `@zeroman.yang/react-auto-components` to GitHub repository `Zeroman/react-auto-components` and workflow file `publish.yml`. The workflow uses a GitHub-hosted runner and OIDC `id-token: write`, without a long-lived npm token. It requires Node >=22.14.0 and npm CLI >=11.5.1. The tag, `package.json` version, and tested commit must match.

The tag-triggered workflow runs its own verification matrix instead of reusing the CI verdict on `main`: CI on `main` runs Chromium only, so a green check-run on the tagged commit does not prove Firefox and WebKit. The `verify` job checks types, lints, runs the unit tests, packs the tarball consumer, and runs the full `chromium`/`firefox`/`webkit` suite on the tagged commit; only then do the two publish jobs run. A failed verification blocks publishing, and a retried tag repeats the matrix.

`scripts/publish-packages.mjs` publishes the component package first and DevTools second, skipping versions already present on npm so a partially completed release can be retried. Each package needs its own npm publishing authorization or Trusted Publisher; the component package’s configuration does not authorize the new DevTools package. `./run.sh release` updates both versions and only the active locales.

A `release` job then reads the registry back and fails unless both packages report the tag version, so a package that npm accepted while the registry stayed incomplete (DevTools 0.8.0) cannot pass silently. It creates the GitHub release for the tag from the `## <version>` section of `docs/CHANGELOG.md`; write that section before tagging, because `scripts/release-notes.mjs` fails without it. An existing release is left untouched, so re-running a tag is safe.

GitHub Actions CI installs from the lockfile, checks types, runs unit tests, builds the real tarball consumer, and runs Chromium tests. Branch protection can require CI before merging; configure it as maintenance needs evolve with external contributions.
