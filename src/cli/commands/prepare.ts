import type { CommandDef } from "citty";
import { defineCommand } from "citty";
import { prepareHooks } from "#/src/tools/hooks/index.js";

export const prepare: CommandDef = defineCommand({
	meta: {
		name: "prepare",
		description: "Install Git hooks with Husky",
	},
	run: prepareHooks,
});
