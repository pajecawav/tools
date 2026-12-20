import fs from "node:fs";
import path from "node:path";
import husky from "husky";

const DEFAULT_HOOKS = {
	"pre-commit": "pt staged",
};

export const prepareHooks = (): void => {
	// Installs from a source archive or in a container may not include .git.
	if (process.env["HUSKY"] === "0" || !fs.existsSync(".git")) {
		return;
	}

	const error = husky();
	if (error) {
		throw new Error(error);
	}
};

export const initHooks = (): void => {
	if (!fs.existsSync(".git")) {
		throw new Error("Must be run in the root of a git repository");
	}

	prepareHooks();

	const huskyDir = path.join(process.cwd(), ".husky");
	fs.mkdirSync(huskyDir, { recursive: true });

	for (const [hook, command] of Object.entries(DEFAULT_HOOKS)) {
		const hookPath = path.join(huskyDir, hook);

		if (!fs.existsSync(hookPath)) {
			fs.writeFileSync(hookPath, command, { mode: 0o755 });
		}
	}
};
