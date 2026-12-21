import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runCommand } from "citty";
import { consola } from "consola";
import { init } from "../dist/cli/commands/init.mjs";
import { defineOxfmtConfig, defineOxlintConfig } from "../dist/index.mjs";

const cli = fileURLToPath(new URL("../dist/cli/index.mjs", import.meta.url));

function project(t, manifest = {}) {
	const cwd = mkdtempSync(join(tmpdir(), "pt-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	writeFileSync(join(cwd, "package.json"), JSON.stringify(manifest));
	const env = Object.fromEntries(
		Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
	);
	env.HUSKY = "1";
	env.PATH = [
		join(cwd, "node_modules/.bin"),
		...env.PATH.split(delimiter).filter(dir => !dir.includes("node_modules")),
	].join(delimiter);
	const pt = (...args) =>
		spawnSync(process.execPath, [cli, ...args], { cwd, env, encoding: "utf8" });
	const git = (...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
	return { cwd, pt, git, env };
}

test("prepare installs bundled Husky without a project binary and respects HUSKY=0", t => {
	const { cwd, pt, git, env } = project(t);
	assert.equal(pt("prepare").status, 0);
	git("init", "-q");
	env.HUSKY = "0";
	assert.equal(pt("prepare").status, 0);
	assert.equal(existsSync(join(cwd, ".husky")), false);
	env.HUSKY = "1";
	const result = pt("prepare");
	assert.equal(result.status, 0, result.stderr);
	assert.equal(git("config", "--local", "core.hooksPath"), ".husky/_");
	assert.ok(existsSync(join(cwd, ".husky/_/pre-commit")));
});

test("Husky dispatches live commands in order with literal Git arguments and stops on failure", t => {
	const { cwd, env, pt, git } = project(t);
	git("init", "-q");
	const bin = join(cwd, "node_modules/.bin");
	mkdirSync(bin, { recursive: true });
	writeFileSync(join(bin, "pt"), `#!/bin/sh\nexec node "${cli}" "$@"\n`, { mode: 0o755 });
	const config = join(cwd, "tools.config.ts");
	writeFileSync(config, `export default { hooks: { "commit-msg": "exit 1" } };`);
	assert.equal(pt("prepare").status, 0);
	const file = join(cwd, ".husky", "commit-msg");
	const wrapper = readFileSync(file, "utf8");
	writeFileSync(
		config,
		`export default { hooks: { "commit-msg": [
		'echo "$1" > log', 'echo "$2" >> log', 'exit 7', 'echo wrong >> log'
	] } };`,
	);
	const result = spawnSync(".husky/_/commit-msg", ["a $(touch unsafe)", "--flag"], {
		cwd,
		env,
		encoding: "utf8",
	});
	assert.equal(result.status, 7, result.stdout + result.stderr);
	assert.equal(readFileSync(join(cwd, "log"), "utf8"), "a $(touch unsafe)\n--flag\n");
	assert.equal(existsSync(join(cwd, "unsafe")), false);
	assert.equal(readFileSync(file, "utf8"), wrapper);
	assert.equal(pt("hook", "not-a-hook").status, 1);
});

test("prepare syncs only managed hooks, including opt-outs and the legacy default", t => {
	const { cwd, git, pt } = project(t);
	git("init", "-q");
	const hooks = join(cwd, ".husky");
	mkdirSync(hooks);
	const pre = join(hooks, "pre-commit");
	const push = join(hooks, "pre-push");
	const custom = join(hooks, "post-commit");
	writeFileSync(pre, "pt staged\n");
	writeFileSync(custom, "echo custom\n");
	const config = join(cwd, "tools.config.ts");
	writeFileSync(
		config,
		`export default { hooks: { "pre-commit": "exit 3", "pre-push": "exit 5", "post-commit": false } };`,
	);
	assert.equal(pt("prepare").status, 0);
	assert.match(readFileSync(pre, "utf8"), /pt hook pre-commit/);
	assert.equal(pt("hook", "pre-push").status, 5);
	writeFileSync(
		config,
		`export default { hooks: { "pre-commit": false, "pre-push": "exit 5" } };`,
	);
	assert.equal(pt("prepare").status, 0);
	assert.equal(existsSync(pre), false);
	assert.equal(existsSync(push), true);
	writeFileSync(config, "export default { hooks: false };");
	assert.equal(pt("hook", "pre-push").status, 0);
	assert.equal(pt("prepare").status, 0);
	assert.equal(existsSync(push), false);
	assert.equal(readFileSync(custom, "utf8"), "echo custom\n");
});

test("lint fails when every check is skipped", t => {
	const { pt } = project(t);
	const result = pt("lint");
	assert.equal(result.status, 1);
	assert.match(result.stderr, /No lint tasks ran/);
});

test("lint --list previews the real commands and skipped steps without executing fixes or checks", t => {
	const { cwd, pt } = project(t, {
		private: true,
		devDependencies: { oxlint: "*", prettier: "*", typescript: "*" },
	});
	writeFileSync(join(cwd, "tsconfig.json"), '{"references":[{"path":"./app"}]}');
	writeFileSync(
		join(cwd, "tools.config.ts"),
		`export default { lint: { extra: {
		schema: { check: "touch checked", fix: "touch fixed" }
	} } };`,
	);
	const normal = pt("lint", "--list");
	assert.equal(normal.status, 0, normal.stderr);
	assert.match(normal.stdout, /format: prettier --check/);
	assert.match(normal.stdout, /typecheck: tsc -b --noEmit/);
	assert.match(normal.stdout, /publint: skipped \(disabled for private packages\)/);
	assert.doesNotMatch(normal.stdout, /touch fixed/);
	const planned = pt("lint", "--fix", "--list");
	assert.equal(planned.status, 0, planned.stderr);
	assert.match(
		planned.stdout,
		/schema:fix: touch fixed.*oxlint: oxlint --fix.*format: prettier --write.*schema: touch checked/s,
	);
	assert.equal(existsSync(join(cwd, "fixed")), false);
	assert.equal(existsSync(join(cwd, "checked")), false);
});

test("lint --only limits both checks and fixes and validates names before writing", t => {
	const { cwd, pt } = project(t, { devDependencies: { oxlint: "*", oxfmt: "*" } });
	writeFileSync(
		join(cwd, "tools.config.ts"),
		`export default { lint: {
		typecheck: "echo types >> log",
		extra: {
			"go-vet": { check: "test -f fixed && echo go >> log", fix: "touch fixed" },
			other: { check: "exit 1", fix: "touch wrong" }
		}
	} };`,
	);
	const typo = pt("lint", "--fix", "--only", "go-vet,typo");
	assert.equal(typo.status, 1);
	assert.match(typo.stderr, /Unknown lint check "typo"/);
	assert.equal(pt("lint", "--only", "--fix").status, 1);
	assert.equal(existsSync(join(cwd, "fixed")), false);
	const selected = pt("lint", "--only", "go-vet", "--fix");
	assert.equal(selected.status, 0, selected.stdout + selected.stderr);
	assert.equal(readFileSync(join(cwd, "log"), "utf8"), "go\n");
	assert.equal(existsSync(join(cwd, "wrong")), false);
	const list = pt("lint", "--only=typecheck", "--only", "go-vet,typecheck", "--list");
	assert.equal(list.status, 0, list.stderr);
	assert.equal(
		list.stdout.trim(),
		"typecheck: echo types >> log\ngo-vet: test -f fixed && echo go >> log",
	);
});

test("lint --skip excludes built-ins, extra checks and their fixes for one run only", t => {
	const { cwd, pt } = project(t);
	writeFileSync(
		join(cwd, "tools.config.ts"),
		`export default { lint: {
		typecheck: "exit 1",
		extra: {
			schema: { check: "exit 2", fix: "touch fixed" },
			remaining: "echo ran >> log"
		}
	} };`,
	);
	for (const flags of [
		["--skip", "typo"],
		["--skip="],
		["--skip", "typecheck", "--only", "remaining"],
	]) {
		const invalid = pt("lint", "--fix", ...flags);
		assert.equal(invalid.status, 1);
		assert.equal(existsSync(join(cwd, "log")), false);
	}
	const result = pt("lint", "--fix", "--skip", "typecheck", "--skip=schema");
	assert.equal(result.status, 0, result.stdout + result.stderr);
	assert.equal(readFileSync(join(cwd, "log"), "utf8"), "ran\n");
	assert.equal(existsSync(join(cwd, "fixed")), false);
	assert.match(pt("lint", "--skip", "typecheck,schema,remaining").stderr, /No lint tasks ran/);
	assert.match(pt("lint").stderr, /Failed: typecheck, schema/);
});

test("lint --fix fixes and formats before typechecking, without swallowing failures", t => {
	const { cwd, pt, env } = project(t, {
		type: "module",
		devDependencies: { oxfmt: "*", oxlint: "*" },
	});
	env.PATH =
		fileURLToPath(new URL("../node_modules/.bin", import.meta.url)) + delimiter + env.PATH;
	writeFileSync(join(cwd, ".oxlintrc.json"), '{"rules":{"curly":"error"}}');
	const file = join(cwd, "source.js");
	const original = "export function f(x){if(x)return 1;return 0}";
	writeFileSync(file, original);
	writeFileSync(
		join(cwd, "tools.config.ts"),
		`export default { lint: { typecheck: "node check.cjs" } };`,
	);
	writeFileSync(
		join(cwd, "check.cjs"),
		`
		const code = require("node:fs").readFileSync("source.js", "utf8");
		if (!code.includes("if (x) {") || !code.endsWith("\\n")) process.exit(1);
	`,
	);
	assert.equal(pt("lint").status, 1);
	assert.equal(readFileSync(file, "utf8"), original);
	const fixed = pt("lint", "--fix");
	assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr);
	assert.equal(pt("lint").status, 0);

	writeFileSync(file, "const = ;");
	const broken = pt("lint", "--fix");
	assert.equal(broken.status, 1);
	assert.match(broken.stderr, /Failed: oxlint, format, typecheck/);
});

test("extra fixes run in order before checks, with named failures even if checks pass", t => {
	const { cwd, pt } = project(t);
	writeFileSync(
		join(cwd, "tools.config.ts"),
		`export default { lint: { extra: {
		short: 'test -f second',
		first: { check: 'test -f first', fix: 'touch first' },
		second: { check: 'test -f second', fix: 'test -f first && touch second' },
	} } };`,
	);
	const before = pt("lint");
	assert.equal(before.status, 1);
	assert.match(before.stderr, /Failed: short, first, second/);
	const fixed = pt("lint", "--fix");
	assert.equal(fixed.status, 0, fixed.stdout + fixed.stderr);
	writeFileSync(
		join(cwd, "tools.config.ts"),
		`export default { lint: { extra: {
		broken: { check: 'echo checked', fix: 'exit 9' },
	} } };`,
	);
	const failed = pt("lint", "--fix");
	assert.equal(failed.status, 1);
	assert.match(failed.stderr, /Failed: broken:fix/);
	assert.match(failed.stdout, /checked/);
});

test("staged runs opted-in project checks once without fixing or passing paths", t => {
	const { cwd, git, pt } = project(t);
	git("init", "-q");
	writeFileSync(
		join(cwd, "tools.config.ts"),
		`export default { lint: { extra: {
		other: 'exit 2',
		go: { check: 'test "$#" = 0 && echo run >> log && test -f ok', fix: 'touch ok', staged: true },
	} } };`,
	);
	for (const name of ["one.go", "two.go"]) {
		writeFileSync(join(cwd, name), "package main");
		git("add", name);
	}
	const result = pt("staged");
	assert.equal(result.status, 1);
	assert.match(result.stderr, /Failed: go/);
	writeFileSync(join(cwd, "ok"), "");
	assert.equal(pt("staged").status, 0);
	assert.equal(readFileSync(join(cwd, "log"), "utf8"), "run\nrun\n");
});

test("both tools skip nested build and test output but still check sources", t => {
	const { cwd, pt, env } = project(t, {
		type: "module",
		devDependencies: { oxfmt: "*", oxlint: "*", "@playwright/test": "*" },
	});
	env.PATH =
		fileURLToPath(new URL("../node_modules/.bin", import.meta.url)) + delimiter + env.PATH;
	const entry = new URL("../dist/index.mjs", import.meta.url).href;
	for (const name of ["oxfmt", "oxlint"]) {
		const factory = name === "oxfmt" ? "defineOxfmtConfig" : "defineOxlintConfig";
		writeFileSync(
			join(cwd, `${name}.config.ts`),
			`import { ${factory} } from "${entry}";\n\nexport default ${factory}({ ignorePatterns: ["custom"] });\n`,
		);
	}
	const formatted = pt("format");
	assert.equal(formatted.status, 0, formatted.stderr);
	for (const dir of [
		"dist",
		"pkg/dist",
		"pkg/coverage",
		".vercel",
		"pkg/playwright-report",
		"test-results",
		"custom",
	]) {
		mkdirSync(join(cwd, dir), { recursive: true });
		writeFileSync(join(cwd, dir, "bad.js"), "const = ;");
	}
	writeFileSync(join(cwd, "source.js"), "export const x = 1;\n");
	const clean = pt("lint");
	assert.equal(clean.status, 0, clean.stdout.slice(0, 1000) + clean.stderr);
	writeFileSync(join(cwd, "source.js"), "const = ;");
	const broken = pt("lint");
	assert.equal(broken.status, 1);
	assert.match(broken.stderr, /Failed: oxlint, format/);
});

test("ignore groups can be disabled or forced without leaking options or changing local rules", t => {
	const { cwd } = project(t, { devDependencies: { nitro: "*", playwright: "*" } });
	const original = process.cwd();
	t.after(() => process.chdir(original));
	process.chdir(cwd);
	for (const define of [defineOxlintConfig, defineOxfmtConfig]) {
		const ignorePatterns = ["**/coverage", "!examples/coverage", "**/custom"];
		const config = define({
			autoIgnore: { dist: false, playwright: false, cssModules: true },
			ignorePatterns,
		});
		assert.equal("autoIgnore" in config, false);
		assert.deepEqual(config.ignorePatterns, [
			"**/.vercel",
			"**/.output",
			"**/.nitro",
			"**/*.module.css.d.ts",
			...ignorePatterns,
		]);
		assert.deepEqual(
			define({ autoIgnore: false, ignorePatterns }).ignorePatterns,
			ignorePatterns,
		);
		assert.ok(define().ignorePatterns.includes("**/playwright-report"));
	}
});

test("staged checks unchanged importers, even without a formatter", t => {
	const { cwd, git, pt } = project(t, { devDependencies: { typescript: "*" } });
	git("init", "-q");
	const bin = join(cwd, "node_modules/.bin");
	mkdirSync(bin, { recursive: true });
	symlinkSync(new URL("../node_modules/.bin/tsc", import.meta.url), join(bin, "tsc"));
	writeFileSync(join(cwd, "tsconfig.json"), "{}");
	writeFileSync(join(cwd, "value.ts"), "export const value = 42;");
	writeFileSync(
		join(cwd, "consumer.ts"),
		'import { value } from "./value"; const s: string = value;',
	);
	git("add", "value.ts", "package.json");
	const result = pt("staged");
	assert.equal(result.status, 1);
	assert.match(result.stdout + result.stderr, /consumer\.ts.*TS2322/);

	writeFileSync(join(cwd, "tools.config.ts"), "export default { lint: { typecheck: false } };");
	assert.equal(pt("staged").status, 0);
});

test("typecheck fails when unavailable and propagates custom exit codes", t => {
	const { cwd, pt } = project(t, { devDependencies: { oxlint: "*" } });
	assert.equal(pt("typecheck").status, 1);
	const config = join(cwd, "tools.config.ts");
	writeFileSync(config, "export default { lint: { typecheck: false } };");
	assert.match(pt("typecheck").stderr, /disabled in tools\.config\.ts/);
	writeFileSync(config, `export default { lint: { typecheck: 'node -e "process.exit(7)"' } };`);
	assert.equal(pt("typecheck").status, 7);
});

test("typecheck checks referenced projects without running the other lint steps", t => {
	const { cwd, pt } = project(t, { devDependencies: { typescript: "*", oxlint: "*" } });
	const bin = join(cwd, "node_modules/.bin");
	mkdirSync(bin, { recursive: true });
	symlinkSync(new URL("../node_modules/.bin/tsc", import.meta.url), join(bin, "tsc"));
	writeFileSync(join(cwd, "tsconfig.json"), '{"files":[],"references":[{"path":"./app.json"}]}');
	writeFileSync(join(cwd, "app.json"), '{"files":["app.ts"]}');
	writeFileSync(join(cwd, "app.ts"), "export const x: string = 42;");
	const result = pt("typecheck");
	assert.notEqual(result.status, 0);
	assert.match(result.stdout + result.stderr, /TS2322/);
	writeFileSync(join(cwd, "app.ts"), "export const x = 42;");
	assert.equal(pt("typecheck").status, 0);
	assert.equal(existsSync(join(cwd, "app.js")), false);
});

test("lint, typecheck and staged run the same custom command without filenames", t => {
	const { cwd, git, pt } = project(t);
	git("init", "-q");
	writeFileSync(
		join(cwd, "tools.config.ts"),
		`export default {
		lint: { typecheck: "node check.cjs && node check.cjs" },
	};`,
	);
	writeFileSync(
		join(cwd, "check.cjs"),
		`
		if (process.argv.length !== 2) process.exit(1);
		require("node:fs").appendFileSync("checks", "x");
	`,
	);
	git("add", "tools.config.ts", "package.json");
	for (const command of ["lint", "typecheck", "staged"]) {
		const result = pt(command);
		assert.equal(result.status, 0, result.stdout + result.stderr);
	}
	assert.equal(readFileSync(join(cwd, "checks"), "utf8"), "xxxxxx");
});

test("format --check fails if the project's formatter cannot start", t => {
	const { cwd, pt } = project(t, { devDependencies: { oxfmt: "*" } });
	const dir = join(cwd, "node_modules/oxfmt");
	mkdirSync(dir, { recursive: true });
	writeFileSync(join(dir, "package.json"), JSON.stringify({ bin: "./missing-formatter" }));
	const result = pt("format", "--check");
	assert.equal(result.status, 1);
	assert.match(result.stderr, /missing-formatter/);
});

test("init --yes scaffolds before git init, then installs hooks without overwriting configs", t => {
	const { cwd, git, pt } = project(t);
	const result = pt("init", "--yes");
	assert.equal(result.status, 0, result.stdout + result.stderr);
	assert.match(readFileSync(join(cwd, "oxfmt.config.ts"), "utf8"), /defineOxfmtConfig\(\);\n$/);
	assert.match(readFileSync(join(cwd, "oxlint.config.ts"), "utf8"), /defineOxlintConfig\(\);\n$/);
	assert.equal(existsSync(join(cwd, ".husky")), false);
	git("init", "-q");
	writeFileSync(join(cwd, "oxfmt.config.ts"), "export default {};\n");
	assert.equal(pt("init", "-y").status, 0);
	assert.equal(readFileSync(join(cwd, "oxfmt.config.ts"), "utf8"), "export default {};\n");
	assert.match(readFileSync(join(cwd, ".husky/pre-commit"), "utf8"), /pt hook pre-commit/);
});

test("init --yes follows formatter detection and respects disabled hooks", t => {
	const { cwd, git, pt } = project(t, { devDependencies: { prettier: "*" } });
	git("init", "-q");
	writeFileSync(join(cwd, "tools.config.ts"), "export default { hooks: false };");
	const result = pt("init", "--yes");
	assert.equal(result.status, 0, result.stdout + result.stderr);
	assert.match(readFileSync(join(cwd, "prettier.config.ts"), "utf8"), /definePrettierConfig/);
	assert.equal(existsSync(join(cwd, "oxfmt.config.ts")), false);
	assert.equal(existsSync(join(cwd, ".husky")), false);
});

test("init changesets creates a usable setup and preserves overrides on rerun", t => {
	const { cwd, git, pt, env } = project(t, {
		name: "sample",
		version: "1.0.0",
		publishConfig: { access: "public" },
		scripts: { build: "tsdown", lint: "pt lint", "changeset:version": "custom-version" },
	});
	git("init", "-q", "-b", "main");
	writeFileSync(join(cwd, "bun.lock"), "");
	const setup = pt("init", "changesets", "--no-install");
	assert.equal(setup.status, 0, setup.stdout + setup.stderr);
	const configPath = join(cwd, ".changeset/config.json");
	const manifestPath = join(cwd, "package.json");
	const manifest = readFileSync(manifestPath, "utf8");
	const config = readFileSync(configPath, "utf8");
	assert.equal(JSON.parse(config).baseBranch, "main");
	assert.equal(JSON.parse(config).access, "public");
	assert.deepEqual(JSON.parse(manifest).scripts, {
		build: "tsdown",
		lint: "pt lint",
		changeset: "changeset",
		"changeset:version": "custom-version",
		"changeset:publish": "bun run build && bun run lint && changeset publish",
	});
	assert.equal(existsSync(join(cwd, ".husky")), false);
	git("add", ".");
	git(
		"-c",
		"user.name=Tester",
		"-c",
		"user.email=test@example.com",
		"-c",
		"commit.gpgSign=false",
		"commit",
		"-qm",
		"init",
	);
	writeFileSync(join(cwd, ".changeset/patch.md"), '---\n"sample": patch\n---\n\nFix.\n');
	const rerun = pt("init", "changesets", "--no-install", "--base-branch", "other");
	assert.equal(rerun.status, 0, rerun.stderr);
	assert.equal(readFileSync(configPath, "utf8"), config);
	assert.equal(readFileSync(manifestPath, "utf8"), manifest);
	const bin = fileURLToPath(import.meta.resolve("@changesets/cli/bin.js"));
	const status = execFileSync(process.execPath, [bin, "status"], { cwd, env, encoding: "utf8" });
	assert.match(status, /sample/);
});

test("init changesets adds the CLI at a pnpm workspace root and keeps the new dependency", t => {
	const { cwd, pt } = project(t);
	writeFileSync(join(cwd, "pnpm-workspace.yaml"), "packages: ['packages/*']\n");
	const bin = join(cwd, "node_modules/.bin");
	mkdirSync(bin, { recursive: true });
	writeFileSync(
		join(bin, "pnpm"),
		`#!/usr/bin/env node
		if (process.argv.slice(2).join(" ") !== "add -D -w @changesets/cli") process.exit(1);
		require("node:fs").writeFileSync("package.json", '{"devDependencies":{"@changesets/cli":"^3.0.0"}}');
	`,
		{ mode: 0o755 },
	);
	const setup = pt("init", "changesets", "--base-branch", "trunk", "--access", "public");
	assert.equal(setup.status, 0, setup.stdout + setup.stderr);
	const config = JSON.parse(readFileSync(join(cwd, ".changeset/config.json"), "utf8"));
	assert.equal(config.baseBranch, "trunk");
	assert.equal(config.access, "public");
	const pkg = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
	assert.equal(pkg.devDependencies["@changesets/cli"], "^3.0.0");
	assert.equal(pkg.scripts["changeset:publish"], "changeset publish");
});

test("init ci runs Playwright through the existing script exactly once and stops", async t => {
	const original = process.cwd();
	t.after(() => process.chdir(original));
	t.mock.getter(process, "stdin", () => ({ isTTY: true }));
	const prompt = t.mock.method(consola, "prompt", async (_, options) =>
		options.type === "select" ? "pnpm" : true,
	);
	for (const script of ["test", "test:e2e", "e2e"]) {
		const { cwd } = project(t, { scripts: { test: "vitest", [script]: "playwright test" } });
		process.chdir(cwd);
		await runCommand(init, { rawArgs: ["ci"] });
		const workflow = readFileSync(".github/workflows/ci.yml", "utf8");
		assert.ok(workflow.includes("playwright install"));
		assert.ok(workflow.includes(`pnpm run ${script}\n`));
		assert.equal(workflow.match(/pnpm run test\n/g)?.length, 1);
		assert.equal(
			prompt.mock.calls.some(call => call.arguments[0].includes("formatter")),
			false,
		);
	}
});
