import { defineCommand, type CommandDef } from "citty";
import { execa } from "execa";
import { loadConfig } from "#/src/config.js";
import { hookCommands } from "#/src/tools/hooks/index.js";

export const hook: CommandDef = defineCommand({
	meta: {
		name: "hook",
		description: "Run a configured Git hook: pt hook <name> [-- <args...>]",
	},
	async run({ rawArgs }) {
		const [name, ...args] = rawArgs;
		if (!name) {
			throw new Error("Missing Git hook name");
		}
		if (args[0] === "--") {
			args.shift();
		}
		const { config } = await loadConfig();
		for (const command of hookCommands(config.hooks, name)) {
			// Pass Git's arguments as positional shell parameters, never as shell source.
			const result = await execa("sh", ["-e", "-c", command, name, ...args], {
				stdio: "inherit",
				preferLocal: true,
				reject: false,
			});
			if (result.failed) {
				if (result.exitCode === undefined) {
					throw result;
				}
				process.exitCode = result.exitCode;
				return;
			}
		}
	},
});
