# Tooling backlog

## After the next release

- [ ] Update consumers to the published version before removing direct Husky dependencies and redundant ignore patterns. Verify a fresh clone with both pnpm and Bun.
- [x] Use `ts-template` as the reference setup for new projects (`pt lint` with explicit publint for a private package).

## Shared presets

- [ ] Export `tsconfig` presets for base, Node, libraries, browsers and React. Keep paths, includes, excludes and project references local.
- [ ] Add `defineTsdownConfig` with shared declaration, unbundle, exports and tsconfig defaults. Check browser libraries, Node CLIs and projects with multiple entries.

## CLI and configuration

- [ ] `pt doctor`: flag missing tools, conflicting formatters, legacy scripts, checks that write files, hook problems and redundant ignores.
- [ ] `pt migrate --dry-run`: preview script/config changes and remove unused tooling only after checking build, dev, workspace and release scripts.
- [x] `pt typecheck`: reuse the existing lint task selection.
- [x] `pt lint --fix`: apply safe fixes and format the project.
- [x] `pt init changesets`: bootstrap the release workflow.
- [ ] `pt init tsconfig`: bootstrap the shared presets.
- [x] Add `lint.extra` for named project checks with optional fixes and pre-commit checks.
- [ ] Configure Git hooks. Keep full-project lint and typechecking as the default.
- [ ] Consider an explicit way to opt out of individual automatic ignore patterns.
