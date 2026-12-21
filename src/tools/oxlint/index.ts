import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import defu from "defu";
import { type OxlintConfig } from "oxlint";
import { projectIgnorePatterns, type IgnoreOptions } from "../../utils.ts";

const CONFIG_FILE_NAME = "oxlint.config.ts";
const CONFIG_TEMPLATE = `
import { defineOxlintConfig } from "@pajecawav/tools";

export default defineOxlintConfig();
`.trimStart();

const defaultConfig: OxlintConfig = {
	plugins: ["unicorn", "typescript", "oxc"],
	categories: {
		correctness: "error",
		suspicious: "warn",
		perf: "warn",
	},
	options: {
		typeAware: true,
	},
	rules: {
		"no-shadow": "off",
		"no-underscore-dangle": "off",
		"no-await-in-loop": "off",
		"typescript/consistent-return": "off",
		"typescript/no-explicit-any": "off",
		"typescript/no-unsafe-type-assertion": "off",
		"typescript/no-unnecessary-type-parameters": "off",
		"unicorn/consistent-function-scoping": "off",
		curly: "error",
	},
};

export const defineOxlintConfig = ({
	autoIgnore,
	...config
}: OxlintConfig & IgnoreOptions = {}): OxlintConfig => {
	const merged = defu(config, defaultConfig);

	return {
		...merged,
		ignorePatterns: projectIgnorePatterns(merged.ignorePatterns, autoIgnore),
	};
};

export const initOxlint = async (): Promise<void> => {
	const configPath = path.join(process.cwd(), CONFIG_FILE_NAME);

	if (!fs.existsSync(configPath)) {
		await fsp.writeFile(configPath, CONFIG_TEMPLATE, { mode: 0o644 });
	}
};
