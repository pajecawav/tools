import type { CommandDef } from "citty";
import { defineCommand } from "citty";
import { consola } from "consola";
import { initHooks } from "#/src/tools/hooks/index.js";
import { initOxfmt } from "#/src/tools/oxfmt/index.js";
import { initOxlint } from "#/src/tools/oxlint/index.js";
import { initPrettier } from "#/src/tools/prettier/index.js";

export const init: CommandDef = defineCommand({
	meta: {
		name: "init",
		description: "Initialize tools",
	},
	subCommands: {
		ci: () => import("./init/ci.js").then(mod => mod.initCi),
	},
	async run({ rawArgs }) {
		// Citty runs the parent after a subcommand, even when CI setup was skipped.
		if (rawArgs.includes("ci")) {
			return;
		}

		const formatter = await consola
			.prompt("Which formatter would you like to use?", {
				type: "select",
				options: ["oxfmt", "prettier"],
				initial: "oxfmt",
				cancel: "reject",
			})
			.catch(() => process.exit(1));

		consola.info("Initializing hooks...");
		await initHooks();

		consola.info(`Initializing ${formatter}...`);
		const initFormatter = formatter === "oxfmt" ? initOxfmt : initPrettier;
		await initFormatter();

		consola.info("Initializing oxlint...");
		await initOxlint();
	},
});
