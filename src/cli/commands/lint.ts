import type { ArgsDef, CommandDef } from "citty";
import { defineCommand } from "citty";
import { consola } from "consola";
import { extraChecks } from "#/src/cli/extra.js";
import { packageTask, shellTask, type PlannedTask, type TaskResult } from "#/src/cli/run.js";
import { loadConfig, type LintConfig } from "#/src/config.js";
import { getProject, type Project } from "#/src/utils.js";
import { planTypecheck } from "./typecheck.js";

interface LintArgs extends ArgsDef {
	fix: { type: "boolean"; description: string };
	list: { type: "boolean"; description: string };
}

interface Step {
	label: string;
	task: PlannedTask | { skipReason: string };
	fix?: PlannedTask;
	writes?: boolean;
}

const planChecks = (project: Project, config: LintConfig, fix: boolean): Step[] => {
	const paths = ["--no-error-on-unmatched-pattern", "."];
	const publint = config.publint ?? !project.isPrivate;
	return [
		{
			label: "oxlint",
			writes: fix,
			task: project.has("oxlint")
				? packageTask("oxlint", fix ? ["--fix", ...paths] : paths)
				: { skipReason: "oxlint is not installed" },
		},
		{
			label: "format",
			writes: fix,
			task: project.formatter
				? packageTask(project.formatter, [fix ? "--write" : "--check", ...paths])
				: { skipReason: "neither oxfmt nor prettier is installed" },
		},
		{ label: "typecheck", task: planTypecheck(project, config) },
		{
			label: "publint",
			task: !publint
				? {
						skipReason:
							config.publint === false
								? "disabled in tools.config.ts"
								: "disabled for private packages",
					}
				: project.has("publint")
					? packageTask("publint")
					: { skipReason: "publint is not installed" },
		},
		...extraChecks(config).map(check => ({
			label: check.label,
			task: shellTask(check.check),
			fix: fix && check.fix ? shellTask(check.fix) : undefined,
		})),
	];
};

export const lint: CommandDef<LintArgs> = defineCommand<LintArgs>({
	meta: {
		name: "lint",
		description: "Run project checks",
	},
	args: {
		list: {
			type: "boolean",
			description: "Show checks, commands and skip reasons without running them",
		},
		fix: {
			type: "boolean",
			description: "Run configured fixes, apply safe Oxlint fixes and format before checking",
		},
	},
	async run({ args }) {
		const { config } = await loadConfig();
		const checks = planChecks(getProject(), config.lint, args.fix === true);
		const fixes = checks.flatMap(({ label, fix }) =>
			fix ? [{ label: `${label}:fix`, task: fix, writes: true }] : [],
		);
		const steps = [...fixes, ...checks];
		if (args.list) {
			for (const { label, task } of steps) {
				const detail = "command" in task ? task.command : `skipped (${task.skipReason})`;
				consola.log(`${label}: ${detail}`);
			}
			return;
		}

		// Writers come first, in order. All remaining checks run in parallel.
		const tasks: Promise<TaskResult>[] = [];
		for (const { label, task, writes } of steps) {
			if ("skipReason" in task) {
				consola.warn(`${label}: skipped (${task.skipReason})`);
				continue;
			}
			const result = task.run(label);
			tasks.push(result);
			if (writes) {
				await result;
			}
		}
		const outcomes = await Promise.all(tasks);
		const failed = outcomes.filter(outcome => outcome.exitCode !== 0);

		if (failed.length > 0) {
			consola.error(`Failed: ${failed.map(outcome => outcome.label).join(", ")}`);
			process.exit(1);
		}

		const passed = outcomes.length;
		if (passed === 0) {
			consola.error("No lint tasks ran. Check your dependencies and tools.config.ts.");
			process.exit(1);
		}

		consola.success(`Lint passed (${passed} tasks)`);
	},
});
