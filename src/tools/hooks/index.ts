import fs from "node:fs";
import path from "node:path";
import { consola } from "consola";
import husky from "husky";
import { loadConfig } from "#/src/config.js";

const hooks = [
	"pre-commit",
	"pre-merge-commit",
	"prepare-commit-msg",
	"commit-msg",
	"post-commit",
	"applypatch-msg",
	"pre-applypatch",
	"post-applypatch",
	"pre-rebase",
	"post-rewrite",
	"post-checkout",
	"post-merge",
	"pre-push",
	"pre-auto-gc",
] as const;

type HookName = (typeof hooks)[number];
export type HooksConfig = false | Partial<Record<HookName, string | string[] | false>>;

export const hookCommands = (config: HooksConfig | undefined, name: string): string[] => {
	const hook = hooks.find(key => key === name);
	if (!hook) {
		throw new Error(`Unknown Git hook: ${name}`);
	}
	const commands =
		config === false
			? false
			: (config?.[hook] ?? (hook === "pre-commit" ? "pt staged" : false));
	if (commands === false) {
		return [];
	}
	return Array.isArray(commands) ? commands : [commands];
};

export const prepareHooks = async (): Promise<void> => {
	// Installs from a source archive or in a container may not include .git.
	if (process.env["HUSKY"] === "0" || !fs.existsSync(".git")) {
		return;
	}

	const { config } = await loadConfig();
	const settings = config.hooks;
	if (settings !== false) {
		for (const name of Object.keys(settings ?? {})) {
			hookCommands(settings, name);
		}
		const error = husky();
		if (error) {
			throw new Error(error);
		}
	}

	for (const hook of hooks) {
		const file = path.join(".husky", hook);
		const script = `# Managed by @pajecawav/tools\npt hook ${hook} -- "$@"\n`;
		const enabled = hookCommands(settings, hook).length > 0;
		if (!fs.existsSync(file)) {
			if (enabled) {
				fs.writeFileSync(file, script, { flag: "wx", mode: 0o755 });
			}
			continue;
		}

		// Only own exact generated scripts, including the original default.
		const content = fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");
		const legacy = hook === "pre-commit" && content.trim() === "pt staged";
		if (content !== script && !legacy) {
			if (settings && Object.hasOwn(settings, hook)) {
				consola.warn(`Keeping custom ${file}; remove it to let pt manage this hook`);
			}
			continue;
		}
		if (!enabled) {
			fs.unlinkSync(file);
		} else if (legacy && settings && Object.hasOwn(settings, hook)) {
			fs.writeFileSync(file, script);
		}
	}
};

export const initHooks = async (): Promise<void> => {
	if (!fs.existsSync(".git")) {
		throw new Error("Must be run in the root of a git repository");
	}

	await prepareHooks();
};
