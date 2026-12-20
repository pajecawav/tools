import defu from "defu";
import type { Configuration } from "lint-staged";
import { getProject, resolveTypecheck, type Project } from "#/src/utils.js";

export type StagedConfig = Configuration;

export const defineLintStagedConfig = (config?: StagedConfig): StagedConfig => {
	return createStagedConfig(getProject(), config);
};

export const createStagedConfig = (
	project: Project,
	config?: StagedConfig,
	override?: string | false,
): StagedConfig => {
	if (typeof config === "function") {
		return config;
	}

	const { formatter } = project;
	const oxlint = project.has("oxlint");
	const typecheck = resolveTypecheck(project, override);
	const defaults: StagedConfig = {};
	const code = "*.{js,jsx,ts,tsx,mjs,mts,cjs,cts}";

	if (formatter) {
		defaults["*.{json,md,yml,yaml,css,scss,sass}"] = `${formatter} --write`;
	}

	if (formatter || oxlint || typecheck !== null) {
		// Only the formatter takes paths. Changes can break importers anywhere in the project.
		defaults[code] = {
			title: [formatter, oxlint && "oxlint", typecheck !== null && "typecheck"]
				.filter(Boolean)
				.join(" → "),
			async task(files) {
				const { execa } = await import("execa");
				if (formatter) {
					await execa(formatter, ["--write", ...files], { preferLocal: true });
				}
				if (oxlint) {
					await execa("oxlint", ["."], { preferLocal: true });
				}
				if (typeof typecheck === "string") {
					await execa(typecheck, { shell: true, preferLocal: true });
				} else if (typecheck) {
					await execa("tsc", typecheck, { preferLocal: true });
				}
			},
		};
	}

	return defu(config, defaults);
};
