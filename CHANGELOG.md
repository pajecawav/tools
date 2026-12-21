# @pajecawav/tools

## 0.2.0

### Minor Changes

- 7828b61: Configure Git hooks as shell commands, ordered lists or `false`. `pt prepare` synchronizes managed Husky scripts and `pt hook` reads the current configuration at runtime.
- b9b21df: Control automatic ignore groups in Oxlint and Oxfmt with `autoIgnore`, preserving explicit patterns.
- 7475266: Add `pt init changesets` to install the CLI and create missing Changesets configuration and release scripts. Detect the package manager from lockfiles when the manifest doesn't specify one.
- e3e2c9c: Add `pt lint --fix` to apply safe Oxlint fixes and format files before the remaining checks.
- 9eaddbc: Preview lint commands, fixes and skip reasons with `pt lint --list` without running checks.
- ef7570a: Add named `lint.extra` shell checks with optional sequential fixes and opt-in pre-commit checks.
- 27ef3b9: Add `pt init --yes` (`-y`) for unattended setup with automatic formatter selection and optional Git hook installation.
- 4a13cfc: Select built-in and custom checks by name with `pt lint --only`, including their fixes.
- c9b27bc: Temporarily exclude checks and their fixes by name with `pt lint --skip`.
- d72d704: Add `pt typecheck` to run the project's configured type check independently of other lint tasks.

### Patch Changes

- 36ff937: update deps
- c10263a: Ignore nested build, coverage and Vercel output in Oxlint and Oxfmt, plus Playwright reports and test results when installed.
- 1e2e786: Resolve tools from the consuming project and fail when a formatter cannot start or lint runs no checks.
- ca5bf10: Install hooks with the bundled Husky dependency and detect merge commits in Git worktrees.
- a6e2ed2: pass `--no-error-on-unmatched-pattern` to formatter and oxlint in `pt format` and `pt lint`
- 62fe8cb: Share project detection and typecheck overrides between `pt lint` and `pt staged`, keep full-project checks and skip missing formatters. Use `defineCommitlintConfig` directly instead of the unused `commitlint` option.
- 27183b4: Keep `pt init ci` separate from project setup and use existing test and Playwright scripts.

## 0.1.0

### Minor Changes

- 2102611: - add `pt lint`: oxlint + format check + typecheck + publint in parallel with labeled output
    - add `pt init ci`: generate a GitHub Actions workflow for pnpm or bun
    - `pt staged --changeset` (or `changesets: true` in `tools.config.ts`): require a changeset before committing
    - `defineOxlintConfig`/`defineOxfmtConfig` auto-detect `ignorePatterns` from the consuming project's deps
