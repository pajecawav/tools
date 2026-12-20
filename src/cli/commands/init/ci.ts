import fs from "node:fs";
import type { CommandDef } from "citty";
import { defineCommand } from "citty";
import { consola } from "consola";
import { ciWorkflowExists, writeCiWorkflow, type CiWorkflowOptions } from "#/src/tools/ci/index.js";
import { getPackageJson, getPackageManager, packageIsInstalled } from "#/src/utils.js";

export const initCi: CommandDef = defineCommand({
	meta: {
		name: "init ci",
		description: "Create a GitHub Actions CI workflow",
	},
	async run() {
		if (!process.stdin.isTTY) {
			consola.error("pt init ci requires an interactive terminal");
			process.exit(1);
		}

		const detected = getPackageManager();

		const packageManagerAnswer = await consola
			.prompt("Which package manager does CI use?", {
				type: "select",
				options: ["pnpm", "bun"],
				initial: detected === "bun" ? "bun" : "pnpm",
				cancel: "reject",
			})
			.catch(() => process.exit(1));

		const scripts = getPackageJson()?.["scripts"];
		const hasScripts = typeof scripts === "object" && scripts !== null;
		const testCommand = hasScripts && "test" in scripts ? scripts.test : undefined;
		const e2eScript =
			hasScripts && "e2e" in scripts
				? "e2e"
				: hasScripts && "test:e2e" in scripts
					? "test:e2e"
					: typeof testCommand === "string" && /\bplaywright\s+test\b/.test(testCommand)
						? "test"
						: undefined;

		const test =
			typeof testCommand === "string" &&
			e2eScript !== "test" &&
			(await consola.prompt("Add a test step?", {
				type: "confirm",
				initial: true,
				cancel: "reject",
			}));

		const e2e =
			e2eScript &&
			(await consola.prompt(`Run Playwright via ${e2eScript}?`, {
				type: "confirm",
				initial: packageIsInstalled("@playwright/test"),
				cancel: "reject",
			}));

		if (ciWorkflowExists()) {
			const overwrite = await consola
				.prompt(".github/workflows/ci.yml already exists. Overwrite?", {
					type: "confirm",
					initial: false,
				})
				.catch(() => process.exit(1));

			if (!overwrite) {
				consola.info("Skipped");

				return;
			}
		}

		const workflowPath = await writeCiWorkflow({
			packageManager: packageManagerAnswer === "bun" ? "bun" : "pnpm",
			test,
			e2e: e2e ? e2eScript : undefined,
			nodeVersionFile: fs.existsSync(".node-version"),
			bunVersionFile: fs.existsSync(".bun-version"),
		} satisfies CiWorkflowOptions);

		consola.success(`Created ${workflowPath}`);
	},
});
