import type { ArgsDef, CommandDef } from "citty";
import { defineCommand } from "citty";
import { consola } from "consola";
import { initHooks, prepareHooks } from "#/src/tools/hooks/index.js";
import { initOxfmt } from "#/src/tools/oxfmt/index.js";
import { initOxlint } from "#/src/tools/oxlint/index.js";
import { initPrettier } from "#/src/tools/prettier/index.js";
import { getProject } from "#/src/utils.js";

interface InitArgs extends ArgsDef {
	yes: { type: "boolean"; alias: "y"; description: string };
}

export const init: CommandDef<InitArgs> = defineCommand<InitArgs>({
	meta: {
		name: "init",
		description: "Initialize tools",
	},
	args: {
		yes: {
			type: "boolean",
			alias: "y",
			description: "Skip prompts and use the project's formatter (default: oxfmt)",
		},
	},
	subCommands: {
		ci: () => import("./init/ci.js").then(mod => mod.initCi),
		changesets: () => import("./init/changesets.js").then(mod => mod.initChangesets),
	},
	async run({ args }) {
		// Citty also runs the parent after a subcommand.
		if (args._.length > 0) {
			return;
		}

		const formatter = args.yes
			? (getProject().formatter ?? "oxfmt")
			: await consola
					.prompt("Which formatter would you like to use?", {
						type: "select",
						options: ["oxfmt", "prettier"],
						initial: "oxfmt",
						cancel: "reject",
					})
					.catch(() => process.exit(1));

		consola.info("Initializing hooks...");
		// Non-interactive scaffolding may run before git init.
		await (args.yes ? prepareHooks() : initHooks());

		consola.info(`Initializing ${formatter}...`);
		const initFormatter = formatter === "oxfmt" ? initOxfmt : initPrettier;
		await initFormatter();

		consola.info("Initializing oxlint...");
		await initOxlint();
	},
});
