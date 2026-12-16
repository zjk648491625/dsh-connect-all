// Render the browser bundle's settings panel without a browser.
//
// The white screen reported from the settings page was a ReferenceError inside
// a tab component (a state value used by the view but never declared). Nothing
// in `node --check` or a key-parity scan catches that, so this test materialises
// the registered SettingsPanel with a tiny hooks engine, renders every tab, and
// fails on any thrown error.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const clientPath = join(here, "..", "lib", "client.js");

let passed = 0;
let failed = 0;
const check = (name, cond, detail) => {
	if (cond) { passed += 1; console.log("  PASS", name); }
	else { failed += 1; console.log("  FAIL", name, detail ?? ""); }
};

// ------------------------------------------------------------ module loader
let registration;
globalThis.__ModuleLoader__ = {
	load(reg) { registration = reg; }
};

// ------------------------------------------------------------ tiny hooks
let activeStore = null;
let dirty = false;

const React = {
	createElement(type, props, ...children) {
		return { type, props: props ?? {}, children };
	},
	useState(init) {
		const store = activeStore;
		const i = store.hookIndex++;
		if (!(i in store.hooks)) store.hooks[i] = typeof init === "function" ? init() : init;
		const set = (next) => {
			const value = typeof next === "function" ? next(store.hooks[i]) : next;
			if (value !== store.hooks[i]) { store.hooks[i] = value; dirty = true; }
		};
		return [store.hooks[i], set];
	},
	useEffect(fn) {
		const store = activeStore;
		const i = store.hookIndex++;
		if (!store.effects[i]) store.effects[i] = { fn, ran: false };
	}
};

// ------------------------------------------------------------ mock status
const presetKey = {
	id: "openai", name: "OpenAI", url: "https://platform.openai.com/api-keys",
	note: "pay as you go", noteEn: "pay as you go", keyless: false, login: "key",
	tier: "paid", kind: "apikey", webAuth: false, risky: false
};
const presetOauth = {
	id: "codex", name: "Codex", url: "https://example.invalid/signin",
	note: "web sign-in", noteEn: "web sign-in", keyless: false, login: "device",
	tier: "paid", kind: "engine", webAuth: true, risky: false
};
const entry = {
	wire: "openai/m1", displayName: "OpenAI · m1", kind: "extra",
	ownedBy: "openai", contextWindow: 128000, available: true
};
const status = {
	ok: true,
	plugin: "dsh-connect-freellmapi",
	provider: "freellmapi",
	displayName: "FreeLLMAPI",
	enabled: true,
	bridgeReady: true,
	settings: {
		enabled: true,
		baseUrl: "http://127.0.0.1:3001",
		hasApiKey: false,
		apiKeyMasked: "",
		hiddenModelIds: [],
		groups: [],
		judgeModel: "",
		synthPrompt: "",
		checkin: { onStart: true, everyHours: 24 },
		quotas: {},
		extraProviders: [{
			id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1",
			hasApiKey: true, apiKeyMasked: "sk-…1234", enabled: true,
			models: ["m1"], canQuota: false, canCheckin: false
		}]
	},
	providers: { extra: [{ id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", hasApiKey: true, enabled: true, models: ["m1"] }] },
	vendors: [{ id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", canQuota: false, canCheckin: false, keyless: false, local: false }],
	presets: [presetKey, presetOauth],
	catalog: [entry],
	catalogVisible: [entry],
	counts: { engine: 0, extra: 1, groups: 0, visible: 1, hidden: 0 },
	hiddenModelIds: [],
	groups: [],
	checkin: { at: undefined, results: [], auto: true },
	freePool: { tiers: { auto: [], smart: [], fast: [] }, models: [] },
	freePoolCooldowns: [],
	engine: { running: false, installed: "8.0.13", baseUrl: "http://127.0.0.1:8317", models: 0, log: [], canStart: true }
};

globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => structuredClone(status) });

// ------------------------------------------------------------ mock context
const captured = { slots: new Map(), effects: [], dicts: {}, events: new Set() };

const mockLocale = {
	register(ns, localeOrDicts, dict) {
		let pairs;
		if (typeof localeOrDicts === "string") pairs = [[localeOrDicts, dict]];
		else pairs = Object.entries(localeOrDicts);
		for (const [locale] of pairs) {
			if (captured.dicts[locale] !== undefined) {
				throw new Error(`locale namespace "${ns}" already has locale "${locale}"`);
			}
		}
		for (const [locale, entries] of pairs) {
			captured.dicts[locale] = entries;
			captured.events.add(locale);
			for (const listener of [...captured.listeners]) listener();
		}
		return () => {
			for (const [locale] of pairs) if (captured.dicts[locale] !== undefined) { delete captured.dicts[locale]; }
			for (const listener of [...captured.listeners]) listener();
		};
	},
	bind(ns) {
		return (key) => captured.dicts.zh?.[key] ?? captured.dicts.en?.[key] ?? key;
	},
	subscribe(listener) {
		captured.listeners.add(listener);
		return () => captured.listeners.delete(listener);
	}
};
captured.listeners = new Set();

const context = {
	effect(fn, label) {
		const dispose = fn();
		captured.effects.push({ label, dispose });
		return dispose;
	},
	locale: mockLocale,
	slots: {
		inject(name, callback) {
			const dispose = callback();
			return dispose;
		},
		register(meta, component) {
			captured.slots.set(`${meta.name}:${meta.id}`, { meta, component });
			return () => captured.slots.delete(`${meta.name}:${meta.id}`);
		}
	}
};

// ------------------------------------------------------------ load the bundle
await import(new URL(`file:///${clientPath.replace(/\\/g, "/")}?t=${Date.now()}`).href);
check("bundle registers a factory", registration?.id === "@zjk01/dsh-connect-freellmapi");

const plugin = registration.factory((id) => {
	if (id === "react") return React;
	throw new Error(`unexpected require ${id}`);
});
check("plugin exposes apply", typeof plugin?.apply === "function");
check("plugin injects slots and locale", Array.isArray(plugin?.inject) && plugin.inject.includes("slots"));

let applyError;
try { plugin.apply(context); } catch (error) { applyError = error; }
check("apply succeeds", applyError === undefined, String(applyError));
check("settings section registered", captured.slots.has("settings.section:dsh-connect-freellmapi"));
check("plugin page registered", captured.slots.has("plugins.bundle.config:dsh-connect-freellmapi-page"));
check("locale dictionaries registered", Object.keys(captured.dicts).length === 2, JSON.stringify(Object.keys(captured.dicts)));

// ------------------------------------------------------------ render engine
function findAll(node, predicate, out = []) {
	if (node == null || typeof node !== "object") return out;
	if (Array.isArray(node)) { for (const item of node) findAll(item, predicate, out); return out; }
	if (predicate(node)) out.push(node);
	if (node.children !== undefined) findAll(node.children, predicate, out);
	return out;
}

const stores = new Map();
let lastTree;

// Expand function components into their rendered output so `findAll` can walk
// the real tree (a plain input tree only holds the component nodes).
function renderNode(node, key) {
	if (node == null || typeof node !== "object") return node;
	if (Array.isArray(node)) return node.map((child, i) => renderNode(child, `${key}[${i}]`));
	if (typeof node.type === "function") {
		const storeKey = `${key}:${node.type.name || "anon"}`;
		let store = stores.get(storeKey);
		if (store === undefined) { store = { hooks: [], effects: [], hookIndex: 0 }; stores.set(storeKey, store); }
		store.hookIndex = 0;
		activeStore = store;
		const props = { ...node.props, children: node.children };
		const out = node.type(props);
		activeStore = null;
		// React's rules of hooks: the count must be identical on every render.
		const used = store.hookIndex;
		if (store.hookCount !== undefined && store.hookCount !== used) {
			throw new Error(`hook count changed for ${node.type.name || "anon"}: ${store.hookCount} -> ${used} (rules of hooks)`);
		}
		store.hookCount = used;
		return renderNode(out, storeKey);
	}
	const children = Array.isArray(node.children)
		? node.children.map((child, i) => renderNode(child, `${key}.${String(node.type)}[${i}]`))
		: node.children;
	return { ...node, children };
}

async function settle(rootComponent, props) {
	for (let pass = 0; pass < 14; pass += 1) {
		dirty = false;
		lastTree = renderNode(React.createElement(rootComponent, props), "root");
		let ran = false;
		for (const store of stores.values()) {
			for (const slot of store.effects) {
				if (slot !== undefined && !slot.ran) {
					slot.ran = true;
					ran = true;
					slot.fn();
				}
			}
		}
		await new Promise((resolve) => setTimeout(resolve, 0));
		if (!dirty && !ran) break;
	}
}

const section = captured.slots.get("settings.section:dsh-connect-freellmapi");
const t = mockLocale.bind("dsh-connect-freellmapi");

// Prove the harness enforces the rules of hooks: the real crash was a hook
// added after an early return, which only a re-render exposes.
{
	let flip = false;
	function Probe() {
		if (flip) React.useState(1);
		return React.createElement("div", {});
	}
	renderNode(React.createElement(Probe, {}), "probe");
	flip = true;
	let thrown;
	try { renderNode(React.createElement(Probe, {}), "probe"); } catch (error) { thrown = error; }
	check("hook-order violations are detected", thrown !== undefined && /hook count changed/.test(String(thrown)), String(thrown));
}

// The SettingsPanel registers through `inject: () => ({ t })`, so the slot
// component receives `{ t }` plus the owner's close.
const render = async () => settle(section.component, { t, close() {} });

let renderError;
try { await render(); } catch (error) { renderError = error; }
check("settings panel renders", renderError === undefined, renderError?.stack?.split("\n").slice(0, 3).join(" | "));

// Click through every tab: this is what the user does and what white-screened.
const tabIds = ["overview", "providers", "models", "free", "groups", "engine", "settings"];
const tabButtons = () => findAll(lastTree, (n) => n.type === "button" && n.props?.role === "tab");
{
	const found = tabButtons();
	check("all seven tabs are rendered", found.length === tabIds.length, String(found.length));
}
for (let idx = 0; idx < tabIds.length; idx += 1) {
	const id = tabIds[idx];
	let clickError;
	try {
		const button = tabButtons()[idx];
		if (button === undefined) throw new Error(`tab button ${id} not found`);
		button.props.onClick();
		await render();
	} catch (error) { clickError = error; }
	check(`tab renders: ${id}`, clickError === undefined, clickError?.message);
}

// The providers tab carries the bulk-import card with its textarea and parse button.
{
	let error;
	try {
		tabButtons()[tabIds.indexOf("providers")]?.props?.onClick();
		await render();
	} catch (e) { error = e; }
	check("providers tab opens", error === undefined, error?.message);
	const textareas = findAll(lastTree, (n) => n.type === "textarea");
	check("bulk import textarea present", textareas.length >= 1, `found ${textareas.length}`);
	const parseButton = findAll(lastTree, (n) => n.type === "button").find((b) => JSON.stringify(b.children).includes("解析"));
	check("bulk import parse button present", parseButton !== undefined);
	// Typing must not throw.
	let typeError;
	try {
		textareas[0]?.props?.onChange?.({ target: { value: "DEEPSEEK_API_KEY=sk-" + "a".repeat(32) } });
		await render();
	} catch (err) { typeError = err; }
	check("typing in the bulk import box works", typeError === undefined, typeError?.message);
}

// ------------------------------------------------------------ duplicate locale guard
{
	// Simulate the hot-reload overlap: the namespace still holds zh from the
	// instance being torn down. The new apply must not fail; it takes en now and
	// zh once the old owner releases it.
	captured.slots.clear();
	captured.effects.length = 0;
	captured.dicts.en = { title: "old-en" };
	captured.dicts.zh = { title: "old-zh" };
	let dupError;
	let apply2;
	try {
		apply2 = plugin.apply({ ...context, slots: { ...context.slots, register: context.slots.register } });
	} catch (error) { dupError = error; }
	check("re-apply survives an occupied namespace", dupError === undefined, String(dupError));
	// Old owner releases both: our instance should end up owning both locales.
	delete captured.dicts.zh;
	delete captured.dicts.en;
	for (const listener of [...captured.listeners]) listener();
	check("locale retaken after release", captured.dicts.zh !== undefined && captured.dicts.en !== undefined,
		JSON.stringify(Object.keys(captured.dicts)));
	void apply2;
}

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
