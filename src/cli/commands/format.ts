import type { ArgsDef, CommandDef } from "citty";
import { defineCommand } from "citty";
import { consola } from "consola";
import { execa } from "execa";
import { resolvePackageBin } from "#/src/cli/run.js";
import { getProject } from "#/src/utils.js";

interface FormatArgs extends ArgsDef {
	check: {
		type: "boolean";
		description: string;
	};
}

export const format: CommandDef<FormatArgs> = defineCommand<FormatArgs>({
	meta: {
		name: "format",
		description: "Format all files",
	},
	args: {
		check: {
			type: "boolean",
			description: "Check formatting without writing files",
		},
	},
	async run({ args }) {
		const { formatter } = getProject();

		if (!formatter) {
			consola.error("Neither oxfmt nor prettier is installed");
			process.exit(1);
		}

		const files = args._.length ? args._ : ["."];

		const result = await execa(
			resolvePackageBin(formatter),
			[args.check ? "--check" : "--write", "--no-error-on-unmatched-pattern", ...files],
			{
				reject: false,
				stdout: "inherit",
				stderr: "inherit",
			},
		);

		if (result.exitCode === undefined) {
			throw result;
		}

		process.exitCode = result.exitCode;
	},
});
