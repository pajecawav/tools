import fs from "node:fs";
import type { ArgsDef, CommandDef } from "citty";
import { defineCommand } from "citty";
import { consola } from "consola";
import { execa } from "execa";
import lintStaged from "lint-staged";
import { extraChecks, runExtra } from "#/src/cli/extra.js";
import { loadConfig } from "#/src/config.js";
import { createStagedConfig } from "#/src/tools/lint-staged/index.js";
import { getProject, type PackageManager } from "#/src/utils.js";

interface StagedArgs extends ArgsDef {
	changeset: {
		type: "boolean";
		description: string;
	};
}

const checkChangeset = async (packageManager: PackageManager): Promise<boolean> => {
	// Repos without changesets and merge commits don't need one
	if (!fs.existsSync(".changeset")) {
		return true;
	}

	const { stdout: mergeHead } = await execa("git", ["rev-parse", "--git-path", "MERGE_HEAD"]);
	if (fs.existsSync(mergeHead)) {
		return true;
	}

	const changesetCommand =
		packageManager === "bun"
			? { file: "bunx", args: ["changeset", "status"] }
			: packageManager === "pnpm"
				? { file: "pnpm", args: ["exec", "changeset", "status"] }
				: { file: "npx", args: ["changeset", "status"] };

	const result = await execa(changesetCommand.file, changesetCommand.args, {
		reject: false,
		stdout: "inherit",
		stderr: "inherit",
	});

	if (result.exitCode !== 0) {
		consola.error("Add a changeset and `git add` it, or commit with --no-verify to skip.");

		return false;
	}

	return true;
};

export const staged: CommandDef<StagedArgs> = defineCommand<StagedArgs>({
	meta: {
		name: "staged",
		description: "Lint staged files",
	},
	args: {
		changeset: {
			type: "boolean",
			description: "Require a changeset (overrides tools.config.ts)",
		},
	},
	async run({ args }) {
		const { config } = await loadConfig();
		const project = getProject();

		if (
			(args.changeset ?? config.changesets) &&
			!(await checkChangeset(project.packageManager))
		) {
			process.exit(1);
		}

		const extra = extraChecks(config.lint).filter(check => check.staged);
		const tasks = createStagedConfig(project, config.staged, config.lint.typecheck);
		if (typeof tasks === "function" || Object.keys(tasks).length > 0) {
			if (!(await lintStaged({ config: tasks }))) {
				process.exit(1);
			}
		} else if (!extra.length) {
			consola.warn("No staged tasks configured");
		}

		// Project checks don't depend on staged extensions or lint-staged's file chunks.
		const results = await Promise.all(extra.map(runExtra));
		const failed = results.filter(result => result.exitCode !== 0);
		if (failed.length) {
			consola.error(`Failed: ${failed.map(result => result.label).join(", ")}`);
			process.exitCode = 1;
		}
	},
});
