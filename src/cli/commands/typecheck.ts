import { defineCommand, type CommandDef } from "citty";
import { consola } from "consola";
import { resolvePackageBin, runTask, type TaskResult } from "#/src/cli/run.js";
import { loadConfig, type LintConfig } from "#/src/config.js";
import { getProject, resolveTypecheck, type Project } from "#/src/utils.js";

type TypecheckStep = { task: Promise<TaskResult> } | { task: null; skipReason: string };

export const runTypecheck = (project: Project, lint: LintConfig): TypecheckStep => {
	const command = resolveTypecheck(project, lint.typecheck);
	if (command === null) {
		return {
			task: null,
			skipReason:
				lint.typecheck === false
					? "disabled in tools.config.ts"
					: "typescript is not installed",
		};
	}

	return {
		task:
			typeof command === "string"
				? runTask("typecheck", command, [], { shell: true })
				: runTask("typecheck", resolvePackageBin("typescript", "tsc"), command),
	};
};

export const typecheck: CommandDef = defineCommand({
	meta: {
		name: "typecheck",
		description: "Check project types using the same command as pt lint",
	},
	async run() {
		const { config } = await loadConfig();
		const step = runTypecheck(getProject(), config.lint);
		if (!step.task) {
			consola.error(`Cannot run typecheck: ${step.skipReason}`);
			process.exitCode = 1;
			return;
		}

		const { exitCode } = await step.task;
		if (exitCode === 0) {
			consola.success("Typecheck passed");
		}
		process.exitCode = exitCode;
	},
});
