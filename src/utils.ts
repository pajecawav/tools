import fs from "node:fs";
import path from "node:path";

const findProjectRoot = (): string | null => {
	let dir = process.cwd();
	const root = path.parse(dir).root;

	while (dir !== root) {
		if (fs.existsSync(path.join(dir, "package.json"))) {
			return dir;
		}

		dir = path.dirname(dir);
	}

	return null;
};

export type PackageManager = "pnpm" | "bun" | "yarn" | "npm";

const detectPackageManager = (root: string | null, field: unknown): PackageManager => {
	const manager = typeof field === "string" ? field.split("@")[0] : undefined;
	if (manager === "pnpm" || manager === "bun" || manager === "yarn" || manager === "npm") {
		return manager;
	}
	const hasFile = (name: string) => root && fs.existsSync(path.join(root, name));
	if (hasFile("pnpm-lock.yaml") || hasFile("pnpm-workspace.yaml")) {
		return "pnpm";
	}
	if (hasFile("bun.lock") || hasFile("bun.lockb")) {
		return "bun";
	}
	return hasFile("yarn.lock") ? "yarn" : "npm";
};

export interface Project {
	root: string | null;
	isPrivate: boolean;
	packageManager: PackageManager;
	formatter: "oxfmt" | "prettier" | null;
	scripts: Record<string, string>;
	has: (name: string) => boolean;
}

// Read once per command or config factory, without caching across projects.
export const getProject = (): Project => {
	const root = findProjectRoot();
	const pkg: Record<string, unknown> = root
		? JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"))
		: {};
	const has = (name: string) =>
		[pkg["dependencies"], pkg["devDependencies"]].some(
			deps => typeof deps === "object" && deps !== null && Object.hasOwn(deps, name),
		);
	const scripts = pkg["scripts"];
	return {
		root,
		isPrivate: pkg["private"] === true,
		packageManager: detectPackageManager(root, pkg["packageManager"]),
		formatter: has("oxfmt") ? "oxfmt" : has("prettier") ? "prettier" : null,
		scripts:
			typeof scripts === "object" && scripts !== null
				? (scripts as Record<string, string>)
				: {},
		has,
	};
};

const hasTsconfigReferences = (root: string | null): boolean => {
	if (!root) {
		return false;
	}

	const tsconfigPath = path.join(root, "tsconfig.json");

	if (!fs.existsSync(tsconfigPath)) {
		return false;
	}

	const raw = fs.readFileSync(tsconfigPath, "utf8");

	try {
		const parsed: unknown = JSON.parse(raw);
		const references =
			typeof parsed === "object" && parsed !== null && "references" in parsed
				? parsed.references
				: undefined;

		return Array.isArray(references) && references.length > 0;
	} catch {
		// tsconfig.json may contain comments or trailing commas, fall back to a text check
		return /"references"\s*:\s*\[/.test(raw);
	}
};

export const resolveTypecheck = (
	project: Project,
	override?: string | false,
): string | string[] | null => {
	if (typeof override === "string") {
		return override;
	}
	if (override === false || !project.has("typescript")) {
		return null;
	}
	return hasTsconfigReferences(project.root) ? ["-b", "--noEmit"] : ["--noEmit"];
};

const ignoreGroups = {
	dist: ["**/dist"],
	coverage: ["**/coverage"],
	vercel: ["**/.vercel"],
	nitro: ["**/.output", "**/.nitro"],
	cssModules: ["**/*.module.css.d.ts"],
	tanstackRouter: ["**/routeTree.gen.ts"],
	playwright: ["**/test-results", "**/playwright-report", "**/blob-report"],
} as const;

type IgnoreGroup = keyof typeof ignoreGroups;
export interface IgnoreOptions {
	/** Override individual detected groups, or disable all built-in ignores. */
	autoIgnore?: false | Partial<Record<IgnoreGroup, boolean>>;
}

export const projectIgnorePatterns = (
	custom: string[] = [],
	autoIgnore: IgnoreOptions["autoIgnore"] = {},
): string[] => {
	if (autoIgnore === false) {
		return [...custom];
	}
	const { has } = getProject();
	const patterns: string[] = [];
	const include = (group: IgnoreGroup, detected = true) => {
		if (autoIgnore[group] ?? detected) {
			patterns.push(...ignoreGroups[group]);
		}
	};
	include("dist");
	include("coverage");
	include("vercel");
	include("nitro", has("nitro"));
	include("cssModules", has("happy-css-modules"));
	include("tanstackRouter", has("@tanstack/react-router") || has("@tanstack/router-plugin"));
	include("playwright", has("@playwright/test") || has("playwright"));

	// Keep the order of caller patterns, including negations.
	return [...patterns.filter(pattern => !custom.includes(pattern)), ...custom];
};
