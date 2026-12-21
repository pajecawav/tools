import { defineCommand, type CommandDef } from "citty";
import { consola } from "consola";
import { packageTask, shellTask, type PlannedTask } from "#/src/cli/run.js";
import { loadConfig, type LintConfig } from "#/src/config.js";
import { getProject, resolveTypecheck, type Project } from "#/src/utils.js";

type TypecheckStep = PlannedTask | { skipReason: string };

export const planTypecheck = (project: Project, lint: LintConfig): TypecheckStep => {
	const command = resolveTypecheck(project, lint.typecheck);
	if (command === null) {
		return {
			skipReason:
				lint.typecheck === false
					? "disabled in tools.config.ts"
					: "typescript is not installed",
		};
	}

	return typeof command === "string"
		? shellTask(command)
		: packageTask("typescript", command, "tsc");
};

export const typecheck: CommandDef = defineCommand({
	meta: {
		name: "typecheck",
		description: "Check project types using the same command as pt lint",
	},
	async run() {
		const { config } = await loadConfig();
		const step = planTypecheck(getProject(), config.lint);
		if ("skipReason" in step) {
			consola.error(`Cannot run typecheck: ${step.skipReason}`);
			process.exitCode = 1;
			return;
		}

		const { exitCode } = await step.run("typecheck");
		if (exitCode === 0) {
			consola.success("Typecheck passed");
		}
		process.exitCode = exitCode;
	},
});
