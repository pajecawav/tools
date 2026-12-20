import fs from "node:fs";
import { defineCommand, type ArgsDef, type CommandDef } from "citty";
import { consola } from "consola";
import { execa } from "execa";
import { getProject, type PackageManager } from "#/src/utils.js";

interface ChangesetsArgs extends ArgsDef {
	"base-branch": { type: "string"; description: string };
	access: { type: "enum"; options: string[]; description: string };
	install: { type: "boolean"; default: true; description: string };
}

const detectBaseBranch = async (): Promise<string> => {
	const origin = await execa("git", ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"], {
		reject: false,
	});
	if (origin.stdout) {
		return origin.stdout.replace(/^origin\//, "");
	}

	const head = await execa("git", ["symbolic-ref", "--short", "HEAD"], { reject: false });
	if (head.stdout === "main" || head.stdout === "master") {
		return head.stdout;
	}
	const main = await execa("git", ["show-ref", "--verify", "--quiet", "refs/heads/main"], {
		reject: false,
	});
	return main.exitCode === 0 ? "main" : "master";
};

const installCli = async (manager: PackageManager): Promise<void> => {
	const install = manager === "npm" ? "install" : "add";
	const workspace = manager === "pnpm" && fs.existsSync("pnpm-workspace.yaml");
	await execa(manager, [install, "-D", ...(workspace ? ["-w"] : []), "@changesets/cli"], {
		stdio: "inherit",
	});
};

export const initChangesets: CommandDef<ChangesetsArgs> = defineCommand<ChangesetsArgs>({
	meta: {
		name: "changesets",
		description: "Set up Changesets and release scripts",
	},
	args: {
		"base-branch": {
			type: "string",
			description: "Base branch for detecting changed packages",
		},
		access: { type: "enum", options: ["public", "restricted"], description: "Package access" },
		install: {
			type: "boolean",
			default: true,
			description: "Install @changesets/cli if missing",
		},
	},
	async run({ args }) {
		const project = getProject();
		if (project.root !== process.cwd()) {
			throw new Error("Run pt init changesets in the directory containing package.json");
		}
		const manager = project.packageManager;
		if (!project.has("@changesets/cli")) {
			if (args.install) {
				await installCli(manager);
			} else {
				consola.warn("Install @changesets/cli before running the release scripts");
			}
		}

		// Read after installation so we keep dependency and package manager edits.
		const raw = fs.readFileSync("package.json", "utf8");
		const pkg: { scripts?: Record<string, string>; publishConfig?: { access?: string } } =
			JSON.parse(raw);
		const configPath = ".changeset/config.json";
		if (!fs.existsSync(configPath)) {
			const config = {
				$schema: "https://unpkg.com/@changesets/config/schema.json",
				changelog: "@changesets/cli/changelog",
				commit: false,
				access:
					args.access ??
					(pkg.publishConfig?.access === "public" ? "public" : "restricted"),
				baseBranch: args["base-branch"] ?? (await detectBaseBranch()),
				updateInternalDependencies: "patch",
			};
			fs.mkdirSync(".changeset", { recursive: true });
			fs.writeFileSync(configPath, JSON.stringify(config, null, "\t") + "\n", { flag: "wx" });
			consola.success(`Created ${configPath} (${config.baseBranch}, ${config.access})`);
		} else {
			consola.info(`Keeping existing ${configPath}`);
		}

		const scripts = (pkg.scripts ??= {});
		const release = [
			...(scripts["build"] ? [`${manager} run build`] : []),
			...(scripts["lint"] ? [`${manager} run lint`] : []),
			"changeset publish",
		];
		const defaults = {
			changeset: "changeset",
			"changeset:version": "changeset version",
			"changeset:publish": release.join(" && "),
		};
		const missing = Object.entries(defaults).filter(([name]) => !Object.hasOwn(scripts, name));
		if (missing.length) {
			Object.assign(scripts, Object.fromEntries(missing));
			const indent = raw.match(/\n([ \t]+)"/)?.[1] ?? "\t";
			fs.writeFileSync("package.json", JSON.stringify(pkg, null, indent) + "\n");
			consola.success(`Added scripts: ${missing.map(([name]) => name).join(", ")}`);
		}
		consola.info("To require a changeset on commit, set changesets: true in tools.config.ts");
	},
});
