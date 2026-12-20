# AGENTS.md

`@pajecawav/tools` — personal npm package of shared TS tooling (config factories for oxlint/oxfmt/prettier/lint-staged/commitlint) plus the `pt` CLI (`src/cli/`) used to bootstrap and run those tools in other projects. Single package; `src/index.ts` re-exports the `define*Config` factories from `src/tools/<tool>/`.

## Commands

- `pnpm dev:cli` — run the CLI from source via tsx (no build). `.husky/pre-commit` uses this (`pnpm dev:cli staged`), so hooks work without building.
- `pnpm build` — tsdown, unbundled (dist mirrors src file-for-file).
- `pnpm lint` — `pt lint` via tsx: oxlint + `tsc -b --noEmit` + format check + publint, in parallel. publint validates `dist/`, so run `pnpm build` first for a meaningful result.
- `pnpm test` — Node integration tests against the built CLI in temporary projects. CI order: install → build → lint → test.
- `pnpm format` — `pt format` via tsx.

- `pnpm changeset` — create a changeset. Every commit that changes `src/` needs a pending changeset (pre-commit runs `pt staged --changeset`; skip with `--no-verify` for version-bump commits and dependency updates).
- Release: `pnpm changeset:version` (bumps version + CHANGELOG) → commit → push → `pnpm changeset:publish`.

## Toolchain quirks

- TypeScript 7 with `isolatedDeclarations` (tsconfig.lib.json): every export needs explicit type annotations. `erasableSyntaxOnly` forbids enums/parameter properties/namespaces.
- Root tsconfig is solution-style with two projects: `tsconfig.lib.json` (nodenext, `src/` only) and `tsconfig.node.json` (bundler resolution; covers root config files like `tsdown.config.ts`, `oxlint.config.ts`).
- Source imports use the `#/*` alias (maps to repo root, e.g. `#/src/utils.js`) and `.js` extensions pointing at `.ts` files (nodenext). tsdown rewrites `#/*` imports to relative paths at build time — don't expect Node to resolve them at runtime.
- `pt format` picks oxfmt vs prettier based on which is in the _consuming_ project's package.json; oxfmt/oxlint/prettier are optional peerDeps.
- `pt lint` runs oxlint + format check + typecheck (`tsc -b --noEmit` when tsconfig has `references`, else `tsc --noEmit`; override via `lint.typecheck` in `tools.config.ts`) + publint (non-private packages), each step skipped when its tool is absent.
- `defineOxlintConfig`/`defineOxfmtConfig` share `projectIgnorePatterns` for build, coverage, Vercel and dependency-specific output. User patterns come last.
- `pt staged --changeset` (or `changesets: true` in `tools.config.ts`) requires a changeset before committing; `pt init ci` generates `.github/workflows/ci.yml` (pnpm/bun).
- `src/config.ts` loads `tools.config.ts` (staged/lint/changesets overrides) via c12. `pt staged` formats staged paths but checks the whole project with Oxlint and the same typecheck as `pt lint`.

## Conventions

- Default branch is `master`. CI (`.github/workflows/ci.yml`) runs on pushes/PRs to master.
- This repo dogfoods the package: root `oxlint.config.ts` imports from local `./src/tools/oxlint/index.ts`; `oxfmt.config.ts` imports `@pajecawav/tools`, which Node self-reference-resolves to this package's own `dist/index.mjs` — a stale/missing build breaks it.
- Deps updated by Renovate with shared config `github>pajecawav/renovate-config`; `pnpm-workspace.yaml` allows esbuild builds.
- Pinned: Node 26 (`.node-version`), pnpm via `packageManager`. pnpm is the only supported package manager.
