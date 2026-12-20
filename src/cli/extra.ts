import { runTask, type TaskResult } from "#/src/cli/run.js";
import type { ExtraCheck, LintConfig } from "#/src/config.js";

type NamedCheck = ExtraCheck & { label: string };

export const extraChecks = (lint: LintConfig): NamedCheck[] =>
	Object.entries(lint.extra ?? {}).map(([label, value]) => {
		const check = typeof value === "string" ? { check: value } : value;
		if (!label.trim() || ["oxlint", "format", "typecheck", "publint"].includes(label)) {
			throw new Error(`Invalid or reserved lint.extra name: "${label}"`);
		}
		if (typeof check?.check !== "string" || !check.check.trim()) {
			throw new Error(`lint.extra.${label} requires a check command`);
		}
		return { label, check: check.check, fix: check.fix, staged: check.staged };
	});

export const runExtra = ({ label, check }: NamedCheck): Promise<TaskResult> =>
	runTask(label, check, [], { shell: true });
