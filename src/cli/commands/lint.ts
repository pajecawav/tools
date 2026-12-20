import type { ArgsDef, CommandDef } from "citty";
import { defineCommand } from "citty";
import { consola } from "consola";
import { extraChecks, runExtra } from "#/src/cli/extra.js";
import type { TaskResult } from "#/src/cli/run.js";
import { resolvePackageBin, runTask } from "#/src/cli/run.js";
import { loadConfig } from "#/src/config.js";
import { getProject } from "#/src/utils.js";
import { runTypecheck } from "./typecheck.js";

interface LintArgs extends ArgsDef {
	fix: { type: "boolean"; description: string };
}

interface Step {
	label: string;
	task: Promise<TaskResult> | null;
	skipReason?: string;
}

type Outcome =
	| { label: string; status: "pass" }
	| { label: string; status: "fail"; exitCode: number }
	| { label: string; status: "skip"; reason: string | undefined };

const runSteps = async (steps: Step[]): Promise<Outcome[]> => {
	return Promise.all(
		steps.map(async (step): Promise<Outcome> => {
			if (!step.task) {
				return { label: step.label, status: "skip", reason: step.skipReason };
			}

			const result = await step.task;

			return result.exitCode === 0
				? { label: step.label, status: "pass" }
				: { label: result.label, status: "fail", exitCode: result.exitCode };
		}),
	);
};

export const lint: CommandDef<LintArgs> = defineCommand<LintArgs>({
	meta: {
		name: "lint",
		description: "Run project checks",
	},
	args: {
		fix: {
			type: "boolean",
			description: "Run configured fixes, apply safe Oxlint fixes and format before checking",
		},
	},
	async run({ args }) {
		const { config } = await loadConfig();
		const project = getProject();

		const steps: Step[] = [];
		const extra = extraChecks(config.lint);
		if (args.fix) {
			for (const { label, fix } of extra) {
				if (fix) {
					const name = `${label}:fix`;
					const task = runTask(name, fix, [], { shell: true });
					steps.push({ label: name, task });
					await task;
				}
			}
		}

		const oxlint = project.has("oxlint")
			? runTask("oxlint", resolvePackageBin("oxlint"), [
					...(args.fix ? ["--fix"] : []),
					"--no-error-on-unmatched-pattern",
					".",
				])
			: null;
		steps.push({
			label: "oxlint",
			task: oxlint,
			skipReason: oxlint ? undefined : "oxlint is not installed",
		});

		// In fix mode both tools write the same files. Finish each writer before
		// starting the next step, retaining failures for the final summary.
		if (args.fix && oxlint) {
			await oxlint;
		}

		const formatterBin = project.formatter && resolvePackageBin(project.formatter);
		const format = formatterBin
			? runTask("format", formatterBin, [
					args.fix ? "--write" : "--check",
					"--no-error-on-unmatched-pattern",
					".",
				])
			: null;
		steps.push({
			label: "format",
			task: format,
			skipReason: formatterBin ? undefined : "neither oxfmt nor prettier is installed",
		});

		if (args.fix && format) {
			await format;
		}

		steps.push({ label: "typecheck", ...runTypecheck(project, config.lint) });

		const publintEnabled = config.lint.publint ?? !project.isPrivate;
		const publint =
			publintEnabled && project.has("publint")
				? runTask("publint", resolvePackageBin("publint"))
				: null;
		steps.push({
			label: "publint",
			task: publint,
			skipReason: publint
				? undefined
				: publintEnabled
					? "publint is not installed"
					: config.lint.publint === false
						? "disabled in tools.config.ts"
						: "disabled for private packages",
		});

		for (const check of extra) {
			steps.push({ label: check.label, task: runExtra(check) });
		}
		const outcomes = await runSteps(steps);

		for (const outcome of outcomes) {
			if (outcome.status === "skip") {
				consola.warn(`${outcome.label}: skipped (${outcome.reason})`);
			}
		}

		const failed = outcomes.filter(outcome => outcome.status === "fail");

		if (failed.length > 0) {
			consola.error(`Failed: ${failed.map(outcome => outcome.label).join(", ")}`);
			process.exit(1);
		}

		const passed = outcomes.filter(outcome => outcome.status === "pass").length;
		if (passed === 0) {
			consola.error("No lint tasks ran. Check your dependencies and tools.config.ts.");
			process.exit(1);
		}

		consola.success(`Lint passed (${passed} tasks)`);
	},
});
