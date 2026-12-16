/**
 * The plugin's own settings, stored under the DSH home (never in FreeLLMAPI's
 * config, which its own dashboard owns).
 *
 * @module dsh-connect-all/settings
 */

import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { GROUP_STRATEGIES } from "./constants.js";
import { normalizeExtraProviders } from "./extra.js";
import { stateDir } from "./paths.js";
import { normalizeThinkingConfig, normalizeThinkingMap } from "./thinking.js";

/** Fresh-install defaults. */
export const DEFAULT_SETTINGS = {
	/** Whether the FreeLLMAPI provider is exposed to DSH at all. */
	enabled: true,
	/** FreeLLMAPI's OpenAI-compatible base URL. */
	baseUrl: "http://127.0.0.1:3001",
	/** The unified API key. Empty = read it from FreeLLMAPI's database automatically. */
	apiKey: "",
	/** FreeLLMAPI checkout/install root (its server/data/freeapi.db lives under it). */
	freellmapiHome: "",
	/** Explicit SQLite database path; overrides the home-derived path. */
	dbPath: "",
	/** Models hidden from the picker (blacklist, like the other connectors). */
	hiddenModelIds: [],
	/** Local custom model groups (addressed by group name as the model id). */
	groups: [],
	/** Model used as the judge/synthesizer for best_of and synthesize groups. */
	judgeModel: "",
	/** Thinking-effort configuration per model wire: { [wire]: { levels, default? } }. */
	thinking: {},
	/** Optional extra prompt for synthesize groups. */
	synthPrompt: "",
	/** OpenAI-compatible providers beyond FreeLLMAPI. */
	extraProviders: [],
	/** Automatic check-in for vendors that support it. */
	checkin: {
		/** Run the check-in when the Host starts. */
		onStart: true,
		/** Run it again every N hours (0 = only on start / manual). */
		everyHours: 24
	},
	/** Last known quota per vendor id: { [vendorId]: { available, currency, label, at } }. */
	quotas: {},
	/** The engine's own API key (generated on first start). */
	engineKey: "",
	/** Loopback port the engine listens on. */
	enginePort: 8317,
	/** Optional outbound proxy for the engine (`http://host:port`). */
	proxyUrl: "",
	/** Ordered fallback combos: [{ id, name, models: [...] }]. */
	combos: [],
	/** Free-pool configuration (include / exclude / opt-in caps). */
	freePool: {}
};

/** Validate one group entry; returns null when it cannot be used. */
export function normalizeGroup(input) {
	if (input === null || typeof input !== "object") return null;
	const name = typeof input.name === "string" ? input.name.trim() : "";
	if (name.length === 0 || name.length > 64) return null;
	// Group names are request model ids: keep them URL/catalog safe and free of
	// the separators FreeLLMAPI's structured ids use.
	if (!/^[A-Za-z0-9._-]+$/.test(name)) return null;
	const models = Array.isArray(input.models)
		? input.models.filter((m) => typeof m === "string" && m.trim().length > 0).map((m) => m.trim())
		: [];
	if (models.length === 0) return null;
	const strategy = GROUP_STRATEGIES.includes(input.strategy) ? input.strategy : "random";
	const description = typeof input.description === "string" ? input.description.trim().slice(0, 300) : "";
	const thinking = input.thinking === undefined ? null : normalizeThinkingConfig(input.thinking);
	return {
		name,
		description,
		models: [...new Set(models)].slice(0, 64),
		strategy,
		enabled: input.enabled !== false,
		...(thinking !== null ? { thinking } : {})
	};
}

/** Normalize the whole group list, dropping invalid entries and duplicate names. */
export function normalizeGroups(list) {
	if (!Array.isArray(list)) return [];
	const seen = new Set();
	const out = [];
	for (const item of list) {
		const group = normalizeGroup(item);
		if (group === null || seen.has(group.name)) continue;
		seen.add(group.name);
		out.push(group);
	}
	return out;
}

/** Normalize the check-in schedule block. */
function normalizeCheckin(input) {
	const base = { ...DEFAULT_SETTINGS.checkin };
	if (input === null || typeof input !== "object") return base;
	const everyHours = Number(input.everyHours);
	return {
		onStart: input.onStart !== false,
		everyHours: Number.isFinite(everyHours) && everyHours >= 0 ? Math.min(everyHours, 24 * 7) : base.everyHours
	};
}

export class SettingsStore {
	#file;
	#values = { ...DEFAULT_SETTINGS };
	#loaded = false;

	constructor(file = join(stateDir(), "settings.json")) {
		this.#file = file;
	}

	all() { return { ...this.#values }; }
	get(key) { return this.#values[key]; }

	/** Merge a patch, dropping unknown keys so a typo cannot stick. */
	async update(patch) {
		const next = { ...this.#values };
		for (const [key, value] of Object.entries(patch ?? {})) {
			if (!(key in DEFAULT_SETTINGS)) continue;
			if (key === "groups") {
				next.groups = normalizeGroups(value);
			} else if (key === "extraProviders") {
				next.extraProviders = normalizeExtraProviders(value);
			} else if (key === "hiddenModelIds") {
				next.hiddenModelIds = Array.isArray(value)
					? [...new Set(value.filter((id) => typeof id === "string" && id.length > 0))]
					: [];
			} else if (key === "checkin") {
				next.checkin = normalizeCheckin(value);
			} else if (key === "thinking") {
				next.thinking = normalizeThinkingMap(value);
			} else if (key === "quotas") {
				next.quotas = value !== null && typeof value === "object" && !Array.isArray(value) ? { ...value } : {};
			} else {
				next[key] = value;
			}
		}
		this.#values = next;
		await this.#persist();
		return this.all();
	}

	async load() {
		if (this.#loaded) return this.all();
		this.#loaded = true;
		try {
			const parsed = JSON.parse(await readFile(this.#file, "utf8"));
			if (parsed && typeof parsed === "object") {
				for (const key of Object.keys(DEFAULT_SETTINGS)) {
					if (key in parsed) this.#values[key] = parsed[key];
				}
				this.#values.groups = normalizeGroups(this.#values.groups);
				this.#values.extraProviders = normalizeExtraProviders(this.#values.extraProviders);
				this.#values.checkin = normalizeCheckin(this.#values.checkin);
				this.#values.thinking = normalizeThinkingMap(this.#values.thinking);
				this.#values.quotas = this.#values.quotas !== null && typeof this.#values.quotas === "object" && !Array.isArray(this.#values.quotas)
					? { ...this.#values.quotas } : {};
				this.#values.hiddenModelIds = Array.isArray(this.#values.hiddenModelIds)
					? [...new Set(this.#values.hiddenModelIds.filter((id) => typeof id === "string" && id.length > 0))]
					: [];
			}
		} catch {
			// No file yet: defaults are the configuration.
		}
		return this.all();
	}

	async #persist() {
		await mkdir(dirname(this.#file), { recursive: true });
		const temporary = `${this.#file}.tmp`;
		await writeFile(temporary, `${JSON.stringify(this.#values, null, 2)}\n`, "utf8");
		await rename(temporary, this.#file);
	}
}
