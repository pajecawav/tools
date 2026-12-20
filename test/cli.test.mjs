import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { runCommand } from "citty";
import { consola } from "consola";
import { init } from "../dist/cli/commands/init.mjs";

const cli = fileURLToPath(new URL("../dist/cli/index.mjs", import.meta.url));

function project(t, manifest = {}) {
	const cwd = mkdtempSync(join(tmpdir(), "pt-"));
	t.after(() => rmSync(cwd, { recursive: true, force: true }));
	writeFileSync(join(cwd, "package.json"), JSON.stringify(manifest));
	const pt = (...args) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
	return { cwd, pt };
}

test("lint fails when every check is skipped", t => {
	const { pt } = project(t);
	const result = pt("lint");
	assert.equal(result.status, 1);
	assert.match(result.stderr, /No lint tasks ran/);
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
