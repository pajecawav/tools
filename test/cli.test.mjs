import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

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
