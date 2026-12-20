import type { ResolvedConfig } from "c12";
import { loadConfig as c12LoadConfig } from "c12";
import type { HooksConfig } from "./tools/hooks/index.js";
import type { StagedConfig } from "./tools/lint-staged/index.js";

export interface ExtraCheck {
	check: string;
	/** Run before checking in `pt lint --fix` only. */
	fix?: string;
	/** Also check the project once per `pt staged` invocation. */
	staged?: boolean;
}

export interface LintConfig {
	extra?: Record<string, string | ExtraCheck>;
	/**
	 * Typecheck command. `false` disables the step.
	 * Defaults to `tsc -b --noEmit` when tsconfig.json has references,
	 * otherwise `tsc --noEmit`.
	 */
	typecheck?: string | false;
	/** Run publint. Defaults to `true` for publishable (non-private) packages. */
	publint?: boolean;
}

export interface ToolsConfig {
	hooks?: HooksConfig;
	staged?: StagedConfig;
	lint: LintConfig;
	/** Require a changeset on every commit (see `pt staged`). */
	changesets: boolean;
}

export const loadConfig = async (): Promise<ResolvedConfig<ToolsConfig>> => {
	return c12LoadConfig<ToolsConfig>({
		name: "tools",
		defaultConfig: {
			lint: {},
			changesets: false,
		},
	});
};

export const defineConfig = (config: Partial<ToolsConfig>): Partial<ToolsConfig> => {
	return config;
};
