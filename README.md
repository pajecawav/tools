# @pajecawav/tools

Shared TypeScript tooling and the `pt` CLI. Run commands from the project root.

## Setup

```sh
pnpm add -D @pajecawav/tools oxfmt oxlint oxlint-tsgolint typescript
pnpm exec pt init
```

`pt init` asks for a formatter, installs Git hooks and creates missing configs and
`.husky/pre-commit`. Choose Prettier if the project uses `prettier` instead of `oxfmt`.
Keep just one formatter in the manifest: `oxfmt` takes precedence when both are present.

Use `pt init --yes` (or `-y`) to skip prompts. It uses the formatter declared
in the project, defaulting to Oxfmt. Existing configs are preserved. If you run
it before `git init`, run `pt prepare` afterwards to install the hooks.

Add these scripts to `package.json`:

```json
{
    "scripts": {
        "lint": "pt lint",
        "format": "pt format",
        "prepare": "pt prepare"
    }
}
```

`pt prepare` uses the Husky dependency shipped with tools. It skips installation
when `.git` is absent or `HUSKY=0`. Projects still using tools 0.1.1 need their own
Husky dependency until they upgrade.

## Commands

- `pt lint` runs Oxlint, a formatting check, TypeScript and publint in parallel.
  Tools are detected from `dependencies` and `devDependencies`. Missing steps are
  reported; failed checks and runs with zero checks return a nonzero exit code.
  Install `publint` in publishable projects and build before linting so it checks
  the current distribution.
- `pt lint --list` shows the planned commands and reasons for skipped checks.
  Add `--fix` to preview fixes in execution order. Neither form runs any tasks.
- `pt lint --only go-vet` runs a single check. Select built-ins and extras by
  name, e.g. `--only format,typecheck` or `--only format --only typecheck`.
  This also limits `--fix` and `--list`. Unknown names fail before any task runs.
- `pt lint --skip typecheck` excludes a check and any associated fix for this run.
  Use `--skip typecheck,publint` or repeat the option. Choose either `--only`
  or `--skip`. Use `--list` with either to preview the selection.
- `pt lint --fix` runs configured extra fixes, applies safe Oxlint fixes, then writes formatting changes
  with Oxfmt or Prettier. Typechecking and publint run on the updated files.
  Any failing step still fails the command.
- `pt typecheck` runs only the typecheck step from `pt lint`. It fails if the step
  is disabled or unavailable and forwards the command's exit code.
- `pt format [paths...]` writes changes. Use `pt format --check` for a read-only check.
- `pt staged` formats staged files. For staged JS/TS it runs Oxlint and typechecking
  across the **whole project**, including unchanged importers. `pt staged --changeset`
  also runs `changeset status` in projects with `.changeset`, except during merges.
- `pt init ci` generates `.github/workflows/ci.yml` for pnpm or Bun. It expects
  `build` and `lint` scripts and can include `test` and Playwright (`e2e`, `test:e2e`,
  or `test` running `playwright test`). It prompts before overwriting an existing workflow.
- `pt init changesets` installs `@changesets/cli` as a dev dependency if missing
  (skip with `--no-install`). It creates `.changeset/config.json` and adds missing
  `changeset`, `changeset:version` and `changeset:publish` scripts. The publish
  script runs `build` and `lint` first when defined. Existing scripts and config
  files are preserved. The base branch comes from `origin/HEAD` or local `main`/`master`,
  falling back to `master`. Access defaults to `restricted` unless `publishConfig.access`
  is `public`. Override either when creating a config, for example:
  `pt init changesets --base-branch main --access public`.

## Configuration

`tools.config.ts` is optional. For example, to generate types before checking them:

```ts
import { defineConfig } from "@pajecawav/tools";

export default defineConfig({
    lint: {
        typecheck: "pnpm generate && tsc --noEmit",
    },
    changesets: true,
});
```

- `lint.typecheck` overrides the shell command for `lint`, `typecheck` and `staged`. Set it
  to `false` to disable the step. By default, projects with TypeScript run `tsc --noEmit`
  or `tsc -b --noEmit` when the root tsconfig has project references.
- `lint.publint` defaults to `true` for non-private packages.
- `staged` accepts a lint-staged configuration. Extra globs extend the defaults;
  a function replaces them.
- `changesets` enables the changeset check by default.

### Named checks

```ts
export default defineConfig({
    lint: {
        extra: {
            "go-vet": "go vet ./...",
            "go-format": {
                check: 'test -z "$(gofmt -l cmd internal)"',
                fix: "gofmt -w cmd internal",
                staged: true,
            },
        },
    },
});
```

Strings are shorthand for `{ check }`. Checks run in parallel with named output.
`--fix` runs fixes sequentially in definition order before checking; either step
can fail the run. `staged: true` runs just the check once after staged tasks,
regardless of file extensions, without appending paths. Built-in task names
(`oxlint`, `format`, `typecheck`, `publint`) are reserved.

### Git hooks

```ts
export default defineConfig({
    hooks: {
        "pre-commit": ["pt staged", "pnpm schemas:check"],
        "commit-msg": 'commitlint --edit "$1"',
        "pre-push": "pnpm test",
    },
});
```

`pt prepare` syncs managed Husky scripts. Run it after adding or removing a hook.
The default `pre-commit` is `pt staged`; specifying a command replaces the default.
Set a hook or the entire `hooks` option to `false` to disable it. Custom files
are preserved; the original single-line `pt staged` is recognized as a default.
Managed scripts call `pt hook <name> -- "$@"`, so edits to commands take effect
immediately. Each command runs in its own `sh` with Git arguments available as
`"$1"`, `"$2"`, etc. A nonzero exit stops the sequence.

### Standalone configs

Each tool also has a standalone factory: `defineOxfmtConfig`, `defineOxlintConfig`,
`definePrettierConfig`, `defineLintStagedConfig` and `defineCommitlintConfig`.
Use the last one in the project's Commitlint config.

```ts
// oxlint.config.ts
import { defineOxlintConfig } from "@pajecawav/tools";

export default defineOxlintConfig({
    autoIgnore: { dist: false, playwright: true },
    ignorePatterns: ["src/generated"],
    rules: { "no-console": "warn" },
});
```

Oxlint and Oxfmt skip `dist`, `coverage` and `.vercel` at any depth. They also
detect Nitro output, generated CSS module declarations, TanStack route trees
and Playwright reports from the project's dependencies. Local patterns go last.
Both factories accept `autoIgnore: false` to disable all built-ins, or per-group
booleans for `dist`, `coverage`, `vercel`, `nitro`, `cssModules`, `tanstackRouter`
and `playwright`. Omitted groups retain detection. Use `true` to force a group
when the dependency only appears in a workspace package. Explicit `ignorePatterns`
are always kept, as are the tools' own ignore rules.

## Development

Run `pnpm install`, `pnpm build`, `pnpm lint` and `pnpm test`. The tests use the
built CLI in temporary projects. For source changes, add a changeset with
`pnpm changeset`.
