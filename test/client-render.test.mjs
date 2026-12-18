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
	useEffect(fn, deps) {
		const store = activeStore;
		const i = store.hookIndex++;
		const prev = store.effects[i];
		const sameDeps = prev !== undefined && (deps === undefined || prev.deps === undefined
			|| (deps.length === prev.deps.length && deps.every((d, j) => Object.is(d, prev.deps[j]))));
		if (prev === undefined) store.effects[i] = { fn, deps, changed: true };
		else if (!sameDeps) store.effects[i] = { fn, deps, changed: true, cleanup: prev.cleanup };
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
	tier: "paid", kind: "engine", engineProvider: "codex", webAuth: true, risky: false
};
const presetClaude = {
	id: "claude", name: "Claude", url: "https://example.invalid/claude",
	note: "web sign-in", noteEn: "web sign-in", keyless: false, login: "paste",
	tier: "paid", kind: "engine", engineProvider: "claude", webAuth: true, risky: true
};
const entry = {
	wire: "openai/m1", displayName: "OpenAI · m1", kind: "extra",
	ownedBy: "openai", contextWindow: 128000, available: true,
	thinking: { levels: ["off", "low", "medium", "high"], default: "high" },
	metrics: { free: true, credits: 0, speed: 90, intel: 80, score: 85, calls7: 4, reliability: 100, avgMs: 800, lastAt: Date.now(), metaMatches: 1, sizeLabel: "Frontier" }
};
const entryPaid = {
	wire: "openai/m2", displayName: "OpenAI · m2", kind: "extra",
	ownedBy: "openai", contextWindow: 128000, available: true,
	metrics: { free: false, credits: 1.25, speed: 30, intel: 60, score: 55, calls7: 0, metaMatches: 1, sizeLabel: "Large" }
};
const entryGroup = {
	wire: "g1", displayName: "g1", kind: "group", ownedBy: "local-group",
	strategy: "random", available: true,
	thinking: { levels: ["off", "low", "medium", "high"], default: "high" }
};
const status = {
	ok: true,
	plugin: "dsh-connect-all",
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
		thinking: { "openai/m1": { levels: ["off", "low", "medium", "high"], default: "high" } },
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
	presets: [presetKey, presetOauth, presetClaude],
	catalog: [entry, entryPaid, entryGroup],
	catalogVisible: [entry],
	counts: { engine: 0, extra: 2, groups: 1, visible: 1, hidden: 0 },
	hiddenModelIds: [],
	groups: [{ name: "g1", description: "组", strategy: "random", models: ["openai/m1"], enabled: true, thinking: { levels: ["off", "low", "medium", "high"], default: "high" } }],
	modelMeta: { fetchedAt: Date.now(), models: 511 },
	checkin: {
		at: undefined,
		auto: true,
		services: [
			{ id: "trae", labelZh: "Trae", labelEn: "Trae", how: "local", hintZh: "本机安装并登录 Trae 后自动签到", hintEn: "Auto after signing in to Trae", state: "already", count: 1, local: true, accounts: 0, readyAccounts: 1, loggedIn: true },
			{ id: "qoder", labelZh: "Qoder", labelEn: "Qoder", how: "local", hintZh: "保存 Qoder 个人访问令牌后自动领取", hintEn: "Save a Qoder PAT", state: null, count: 0, local: false, accounts: 1, readyAccounts: 1, loggedIn: true },
			{ id: "doubao", labelZh: "豆包", labelEn: "Doubao", how: "local", hintZh: "在豆包电脑版或浏览器登录后自动读取", hintEn: "Sign in to Doubao", state: null, count: 0, local: false, accounts: 1, readyAccounts: 1, loggedIn: true },
			{ id: "workbuddy", labelZh: "WorkBuddy", labelEn: "WorkBuddy", how: "local", hintZh: "登录 WorkBuddy 后自动签到", hintEn: "Auto after signing in to WorkBuddy", state: null, count: 0, local: true, accounts: 0, readyAccounts: 1, loggedIn: true },
			{ id: "lingxi", labelZh: "WPS 灵犀", labelEn: "WPS Lingxi", how: "manual", hintZh: "本机已登录 WPS 灵犀可自动签到", hintEn: "WPS Lingxi auto sign-in", state: null, count: 0, local: false, accounts: 1, readyAccounts: 1, loggedIn: true },
			{ id: "xiaohuanxiong", labelZh: "商汤小浣熊", labelEn: "SenseTime Raccoon", how: "manual", hintZh: "填入浏览器 Cookie 里的 xhx_token", hintEn: "Paste the xhx_token cookie", state: null, count: 0, local: false, accounts: 0, readyAccounts: 0, loggedIn: false },
			{ id: "lobsterai", labelZh: "LobsterAI", labelEn: "LobsterAI", how: "local", hintZh: "在 LobsterAI 客户端登录后自动签到", hintEn: "Auto after signing in to LobsterAI", state: null, count: 0, local: false, accounts: 0, readyAccounts: 0, loggedIn: false },
			{ id: "chatglm", labelZh: "智谱清言", labelEn: "Zhipu Qingyan", how: "local", hintZh: "在智谱清言客户端登录后自动签到", hintEn: "Auto after signing in to Zhipu Qingyan", state: null, count: 0, local: true, accounts: 0, readyAccounts: 1, loggedIn: true },
			{ id: "quwork", labelZh: "QuWork", labelEn: "QuWork", how: "local", hintZh: "在 QuWork 客户端登录后自动签到", hintEn: "Auto after signing in to QuWork", state: "failed", count: 1, local: false, accounts: 0, readyAccounts: 0, loggedIn: false }
		],
		results: [
			{ id: "trae", label: "Trae", state: "already", at: new Date().toISOString() },
			{ id: "codex", label: "Codex", state: "failed", message: "boom", advice: "重新授权即可", at: new Date().toISOString() },
			{ id: "qoder:2", label: "Qoder（小号）", state: "signed", credit: 100, at: new Date().toISOString() }
		],
		streaks: { trae: 3 },
		totals: { qoder: 200 },
		manual: [
			{
				id: "lingxi", label: "WPS 灵犀", how: "在 lingxi.wps.cn 登录后复制 wps_sid",
				custom: false, fields: [{ key: "wps_sid", label: "wps_sid" }],
				accounts: [{ id: "1", name: "主号" }]
			}
		],
		qoders: [{ id: "1", name: "主号", region: "cn" }],
		doubaos: [{ id: "1", name: "豆包（Chrome）", from: "browser" }],
		officeaces: [{ id: "1", name: "华为项目" }],
		custom: [{ id: "my-checkin", label: "我的签到", targets: ["example.com"] }],
		prompt: "请帮我查一下这个站点的签到接口"
	},
	local: [
		{
			id: "openai", name: "OpenAI", preset: true, loggedIn: false, channels: [], detail: "本机未检测到登录"
		},
		{
			id: "codex", name: "Codex", preset: true, loggedIn: true,
			channels: [{ channel: "engine", label: "内置引擎", state: "logged-in", detail: "acct@example.com" }],
			detail: "acct@example.com"
		},
		{
			id: "workbuddy", name: "WorkBuddy", preset: false, loggedIn: true,
			channels: [{ channel: "client", label: "桌面客户端", state: "logged-in", detail: "WorkBuddy 账号" }],
			detail: "WorkBuddy 账号"
		},
		{
			id: "trae", name: "Trae", preset: false, loggedIn: true,
			channels: [{ channel: "client", label: "桌面客户端", state: "logged-in", detail: "Trae CN" }],
			detail: "Trae CN"
		}
	],
	freePool: { tiers: { auto: [], smart: [], fast: [] }, models: [] },
	freePoolCooldowns: [],
	engine: { running: true, installed: "8.0.13", baseUrl: "http://127.0.0.1:8317", models: 1, log: [], canStart: true, management: true }
};

let pollReady = false;
const responseFor = (payload) => ({ ok: true, status: 200, json: async () => payload });
const requests = [];
let heldAction = "";
let releaseHeld = null;
globalThis.fetch = async (url, init) => {
	const match = String(url).match(/[?&]action=([^&]+)/);
	const action = match === null ? "" : decodeURIComponent(match[1]);
	let body;
	try { body = init?.body ? JSON.parse(init.body) : undefined; } catch { body = undefined; }
	if (action.length > 0) requests.push({ action, body });
	if (heldAction.length > 0 && action === heldAction) {
		heldAction = "";
		return new Promise((resolve) => {
			releaseHeld = () => resolve(responseFor({ ok: true }));
		});
	}
	if (action === "start-signin") {
		return responseFor({
			ok: true, id: "auth-1", authorizeUrl: "https://auth.example/start",
			flow: "device", userCode: "ABCD-1234", engine: true
		});
	}
	if (action === "poll-signin") return responseFor({ ok: true, ready: pollReady });
	if (action === "finish-signin") return responseFor({ ok: true });
	if (action === "detect-local") return responseFor({ ok: true, local: [], all: status.local });
	if (action === "detect-sessions") {
		return responseFor({
			ok: true, message: "发现 2 个可用厂商",
			providers: [
				{ id: "openai", name: "OpenAI", baseUrl: "https://api.openai.com/v1", alreadySaved: true, hasKey: true, keyHint: "sk-…1234", source: "env", detail: "OPENAI_API_KEY" },
				{ id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", alreadySaved: false, hasKey: true, keyHint: "gsk_…", source: "file", detail: "~/.config/groq.json" }
			]
		});
	}
	if (action === "ai-generate-group") {
		return responseFor({
			ok: true, aiUsed: true,
			message: "AI 已生成模型组「code-group」，自动勾选 1 个模型，请检查后保存",
			group: { name: "code-group", description: "写代码用", strategy: "random", models: ["openai/m1"] }
		});
	}
	if (action.length > 0) return responseFor({ ok: true });
	return responseFor(structuredClone(status));
};
// The poll effect arms an interval; keep the test process from waiting on it.
globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};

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
check("bundle registers a factory", registration?.id === "@zjk01/dsh-connect-all");

const plugin = registration.factory((id) => {
	if (id === "react") return React;
	throw new Error(`unexpected require ${id}`);
});
check("plugin exposes apply", typeof plugin?.apply === "function");
check("plugin injects slots and locale", Array.isArray(plugin?.inject) && plugin.inject.includes("slots"));

let applyError;
try { plugin.apply(context); } catch (error) { applyError = error; }
check("apply succeeds", applyError === undefined, String(applyError));
check("settings section registered", captured.slots.has("settings.section:dsh-connect-all"));
check("plugin page registered", captured.slots.has("plugins.bundle.config:dsh-connect-all-page"));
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
				if (slot !== undefined && (slot.changed === true || !slot.ran)) {
					if (typeof slot.cleanup === "function") {
						try { slot.cleanup(); } catch { /* ignore */ }
					}
					slot.ran = true;
					slot.changed = false;
					ran = true;
					const cleanup = slot.fn();
					slot.cleanup = typeof cleanup === "function" ? cleanup : undefined;
				}
			}
		}
		await new Promise((resolve) => setTimeout(resolve, 0));
		if (!dirty && !ran) break;
	}
}

const section = captured.slots.get("settings.section:dsh-connect-all");
const t = mockLocale.bind("dsh-connect-all");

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
const tabIds = ["overview", "providers", "models", "free", "groups", "checkin", "settings"];
const tabButtons = () => findAll(lastTree, (n) => n.type === "button" && n.props?.role === "tab");
{
	const found = tabButtons();
	check("all tabs are rendered", found.length === tabIds.length, String(found.length));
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

// ------------------------------------------------- overview (simple summary)
const textOf = (node) => {
	if (node === null || node === undefined) return "";
	if (typeof node === "string" || typeof node === "number") return String(node);
	if (Array.isArray(node)) return node.map(textOf).join("");
	if (typeof node === "object") return textOf(node.children);
	return "";
};
const clickTab = async (id) => {
	tabButtons()[tabIds.indexOf(id)]?.props?.onClick();
	await render();
};

{
	await clickTab("overview");
	const text = textOf(lastTree);
	check("overview shows connected vendors count and names", text.includes("已接入厂商") && text.includes("OpenAI"), text.slice(0, 300));
	check("overview shows check-in vendors count and names", text.includes("已签到厂商") && text.includes("Trae") && text.includes("Qoder"), text.slice(0, 400));
	check("overview shows model totals and token estimate", text.includes("接入总模型") && text.includes("免费模型") && text.includes("可用 Token（估算）") && text.includes("128K"), text.slice(0, 500));
	check("overview keeps stat boxes and runtime", text.includes("已登录") && text.includes("今日已签到") && text.includes("运行状态"), text.slice(0, 700));
	const goBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "去厂商页接入");
	check("overview has go-to-providers button", goBtn !== undefined);
	let jumpError;
	try { goBtn?.props.onClick(); await render(); } catch (error) { jumpError = error; }
	const providersSelected = tabButtons().find((b) => textOf(b) === "厂商")?.props?.["aria-selected"];
	check("overview button switches to the providers tab", jumpError === undefined && providersSelected === "true", jumpError?.message ?? String(providersSelected));
	await clickTab("overview");
}

// ------------------------------- providers: unified list, single detect, web auth
{
	await clickTab("providers");
	const text = textOf(lastTree);
	check("providers merges connected and local sign-ins in one card", text.includes("已登录 / 已接入的厂商") && text.includes("OpenAI") && text.includes("Trae") && text.includes("WorkBuddy"), text.slice(0, 400));
	check("providers has one detect button", findAll(lastTree, (n) => n.type === "button" && textOf(n) === "检测本机").length === 1);
	check("old batch detection and local-tools cards are gone", !text.includes("批量检测所选") && !text.includes("本机登录的接入方") && findAll(lastTree, (n) => n.props?.className === "lb-picker-check").length === 0, text.slice(0, 500));
	const cards = findAll(lastTree, (n) => n.type === "div" && n.props?.className === "lb-card");
	const topCardText = textOf(cards[0] ?? {});
	check("provider action buttons sit in the top card", ["接入厂商", "检测本机", "一键网页授权", "刷新额度"].every((label) => topCardText.includes(label)), topCardText);
	check("inline preset list is gone", !text.includes("预设厂商（3）") && findAll(lastTree, (n) => n.type === "li" && n.props?.className === "lb-picker-row").length === 0, text.slice(0, 500));
	const addVendorBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "接入厂商");
	check("add provider button present", addVendorBtn !== undefined);

	const traeRow = findAll(lastTree, (n) => n.type === "div" && String(n.props?.className ?? "").includes("lb-row-click") && textOf(n).includes("Trae"))[0];
	check("unified row for Trae exists", traeRow !== undefined);
	let dialogError;
	try { traeRow?.props.onClick(); await render(); } catch (error) { dialogError = error; }
	const modal = findAll(lastTree, (n) => n.type === "div" && n.props?.role === "dialog")[0];
	check("row opens the connect dialog for Trae", dialogError === undefined && modal !== undefined && textOf(modal).includes("接入：Trae"), dialogError?.message ?? textOf(modal ?? {}).slice(0, 200));
	check("dialog shows local sign-in channels and status", modal !== undefined && textOf(modal).includes("Trae CN") && textOf(modal).includes("本机登录状态"), textOf(modal ?? {}).slice(0, 300));
	const closeBtn = findAll(modal, (n) => n.type === "button").find((b) => textOf(b) === "关闭");
	check("dialog has a close button", closeBtn !== undefined);
	try { closeBtn?.props.onClick(); await render(); } catch (error) { check("dialog closes without throwing", false, error.message); }
	check("dialog closes", findAll(lastTree, (n) => n.props?.role === "dialog").length === 0);

	// One detect button: results hide already-connected vendors.
	const detectBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "检测本机");
	let detectError;
	try { await detectBtn?.props.onClick(); await render(); await render(); } catch (error) { detectError = error; }
	const afterDetect = textOf(lastTree);
	check("detect runs without throwing", detectError === undefined, detectError?.message);
	check("detect results hide already-connected vendors", afterDetect.includes("发现可导入（1）") && afterDetect.includes("Groq"), afterDetect.slice(0, 900));
	const importBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "导入");
	check("detected result has an import button", importBtn !== undefined);
	let importError;
	try { await importBtn?.props.onClick(); await render(); } catch (error) { importError = error; }
	check("importing a detected vendor does not throw", importError === undefined, importError?.message);

	// One-click web authorisation: signed-in Codex is skipped, Claude is launched.
	const webBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "一键网页授权");
	check("one-click web auth button present", webBtn !== undefined);
	let webError;
	try { await webBtn?.props.onClick(); await render(); await render(); } catch (error) { webError = error; }
	const webConfirm = textOf(lastTree);
	check("one-click web auth asks for risk confirmation", webError === undefined && webConfirm.includes("仍要开始授权") && webConfirm.includes("封号风险") && !webConfirm.includes("等待授权"), webError?.message ?? webConfirm.slice(0, 900));
	const webConfirmBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "仍要开始授权");
	let webConfirmError;
	try { await webConfirmBtn?.props.onClick(); await render(); await render(); } catch (error) { webConfirmError = error; }
	const afterWeb = textOf(lastTree);
	check("web auth launches only unsigned vendors", webConfirmError === undefined && afterWeb.includes("Claude") && afterWeb.includes("等待授权") && afterWeb.includes("ABCD-1234"), webConfirmError?.message ?? afterWeb.slice(0, 900));
	check("post-launch web auth keeps the subscription risk notice", afterWeb.includes("封号风险"), afterWeb.slice(0, 900));
	check("web auth leaves signed-in Codex out", findAll(lastTree, (n) => textOf(n) === "等待授权").length === 1, String(findAll(lastTree, (n) => textOf(n) === "等待授权").length));
	const cancelAll = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "全部取消");
	let cancelError;
	try { await cancelAll?.props.onClick(); await render(); } catch (error) { cancelError = error; }
	check("cancelling web auth does not throw", cancelError === undefined, cancelError?.message);
	check("web auth panel closes", !textOf(lastTree).includes("等待授权"));

	// "Add provider" opens the picker modal; searching and picking Codex then
	// opens the per-vendor connect dialog.
	let pickerError;
	try {
		addVendorBtn?.props.onClick();
		await render();
	} catch (error) { pickerError = error; }
	const picker = findAll(lastTree, (n) => n.type === "div" && n.props?.role === "dialog")[0];
	check("add provider opens the picker modal", pickerError === undefined && picker !== undefined && textOf(picker).includes("选择要接入的厂商") && findAll(picker, (n) => n.type === "li" && n.props?.className === "lb-picker-row").length === 3, pickerError?.message ?? textOf(picker ?? {}).slice(0, 300));
	let pickerSearchError;
	try {
		const search = findAll(picker, (n) => n.type === "input")[0];
		search?.props?.onChange({ target: { value: "claude" } });
		await render();
	} catch (error) { pickerSearchError = error; }
	const filteredPicker = findAll(lastTree, (n) => n.type === "div" && n.props?.role === "dialog")[0];
	check("picker search filters providers", pickerSearchError === undefined && findAll(filteredPicker, (n) => n.type === "li" && n.props?.className === "lb-picker-row").length === 1 && textOf(filteredPicker).includes("Claude"), pickerSearchError?.message ?? textOf(filteredPicker ?? {}).slice(0, 300));
	try {
		const search = findAll(filteredPicker, (n) => n.type === "input")[0];
		search?.props?.onChange({ target: { value: "" } });
		await render();
	} catch { /* ignore */ }
	const codexRow = findAll(lastTree, (n) => n.type === "li" && n.props?.className === "lb-picker-row" && textOf(n).includes("Codex"))[0];
	check("preset row exists for Codex", codexRow !== undefined);
	const connectBtn = findAll(codexRow, (n) => n.type === "button").find((b) => textOf(b) === "接入");
	check("preset row has a connect button", connectBtn !== undefined);
	let modalError;
	try {
		connectBtn?.props.onClick();
		await render();
	} catch (error) { modalError = error; }
	check("connect dialog opens without errors", modalError === undefined, modalError?.message);
	const modalText = textOf(findAll(lastTree, (n) => n.props?.role === "dialog")[0] ?? {});
	check("codex dialog shows its engine sign-in status", modalText.includes("acct@example.com"), modalText.slice(0, 300));
	check("browser sign-in dialog does not show the API key form", !modalText.includes("填写 API key"), modalText.slice(0, 300));
	check("subscription dialog warns about account risk", modalText.includes("订阅 OAuth 模型由内置引擎") && modalText.includes("封号风险"), modalText.slice(0, 500));

	const startBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "开始授权");
	check("start authorisation button present", startBtn !== undefined);
	let authError;
	try {
		await startBtn?.props.onClick();
		await render();
		await render();
	} catch (error) { authError = error; }
	check("starting authorisation does not throw", authError === undefined, authError?.message);
	const afterAuth = textOf(findAll(lastTree, (n) => n.props?.role === "dialog")[0] ?? {});
	check("auth dialog shows the link and open/copy buttons", afterAuth.includes("https://auth.example/start") && afterAuth.includes("打开授权页") && afterAuth.includes("复制链接"), afterAuth.slice(0, 500));
	check("device flow shows the device code", afterAuth.includes("ABCD-1234"), afterAuth.slice(0, 500));
	check("auth dialog waits for authorisation", afterAuth.includes("等待授权中"), afterAuth.slice(0, 600));
	const copyBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "复制链接");
	let copyError;
	try { await copyBtn?.props.onClick(); await render(); } catch (error) { copyError = error; }
	check("copy link handles a missing clipboard", copyError === undefined, copyError?.message);
	const closeBtn2 = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "关闭");
	try { closeBtn2?.props.onClick(); await render(); } catch { /* ignore */ }
	check("connect dialog closes", findAll(lastTree, (n) => n.props?.role === "dialog").length === 0);
}

// ------------------------------------------------------------ models tab
{
	await clickTab("models");
	const text = textOf(lastTree);
	check("models tab uses a single card", findAll(lastTree, (n) => n.type === "div" && n.props?.className === "lb-card").length === 1, String(findAll(lastTree, (n) => n.type === "div" && n.props?.className === "lb-card").length));
	check("models tab shows metric chips", text.includes("倍率 ×0") && text.includes("速度 90") && text.includes("智能 80") && text.includes("评分 85") && text.includes("活跃 4"), text.slice(0, 900));
	check("models tab shows paid multiplier and metrics", text.includes("倍率 ×1.25") && text.includes("速度 30") && text.includes("评分 55"), text.slice(0, 1400));
	check("models tab no longer mentions FreeLLMAPI", !text.includes("FreeLLMAPI"), text.slice(0, 1200));
	check("models tab shows catalogue status", text.includes("公开模型目录") && text.includes("511"), text.slice(0, 600));

	const helpButtons = () => findAll(lastTree, (n) => n.type === "button" && String(n.props?.className ?? "").includes("lb-help-btn"));
	check("grey hint text is hidden behind help icons", !text.includes("勾选 = 在 DSH 中可见") && !text.includes("速度/智能来自公开模型目录") && !text.includes("「一键勾选免费」勾选所有确认免费的模型") && !text.includes("思考强度就是 DSH 模型选择器里的 Effort 档位"), text.slice(0, 1200));
	check("models tab has help icons", helpButtons().length >= 4, String(helpButtons().length));
	let helpError;
	try {
		helpButtons()[0]?.props.onClick();
		await render();
	} catch (e) { helpError = e; }
	check("clicking a help icon opens the hint popover", helpError === undefined && textOf(lastTree).includes("勾选 = 在 DSH 中可见") && findAll(lastTree, (n) => n.props?.role === "tooltip").length === 1, helpError?.message ?? textOf(lastTree).slice(0, 1000));
	try {
		helpButtons()[0]?.props.onClick();
		await render();
	} catch { /* ignore */ }
	check("clicking help again closes the hint", !textOf(lastTree).includes("勾选 = 在 DSH 中可见"));

	const metricSelect = () => findAll(lastTree, (n) => n.type === "select" && n.props?.["aria-label"] === "指标")[0];
	const metricOptionsText = findAll(metricSelect() ?? {}, (n) => n.type === "option").map((o) => textOf(o));
	check("metric picker offers range, Top and best modes", ["不限", "速度", "智能", "评分", "活跃", "倍率", "速度 Top", "智能 Top", "评分 Top", "活跃 Top", "速度最优", "智能最优"].every((label) => metricOptionsText.includes(label)) && findAll(lastTree, (n) => n.type === "input" && n.props?.type === "number").length === 0, JSON.stringify(metricOptionsText));
	check("old quick pick row is gone", !text.includes("快捷选择") && !findAll(lastTree, (n) => n.type === "button" && ["速度最优", "智能最优", "速度 Top 10"].includes(textOf(n))).length, text.slice(0, 800));
	const rows = () => findAll(lastTree, (n) => n.type === "li" && n.props?.className === "lb-model").map((n) => textOf(n));
	const rangeInputs = () => findAll(lastTree, (n) => n.type === "input" && n.props?.type === "range");
	const minRange = () => findAll(lastTree, (n) => n.type === "input" && n.props?.className === "lb-range-min")[0];
	const maxRange = () => findAll(lastTree, (n) => n.type === "input" && n.props?.className === "lb-range-max")[0];
	const sortSelect = () => findAll(lastTree, (n) => n.type === "select" && findAll(n, (o) => o.type === "option" && textOf(o) === "名称").length === 1)[0];
	let topError;
	try {
		metricSelect()?.props.onChange({ target: { value: "speedTop" } });
		await render();
	} catch (e) { topError = e; }
	check("selecting speed Top shows a Top slider", topError === undefined && metricSelect()?.props.value === "speedTop" && rangeInputs().length === 1 && textOf(lastTree).includes("Top 10"), topError?.message ?? JSON.stringify(rangeInputs().map((r) => r.props)));
	check("Top mode locks sorting to its metric", sortSelect()?.props.disabled === true && sortSelect()?.props.value === "speed", JSON.stringify(sortSelect()?.props ?? {}));
	try {
		rangeInputs()[0]?.props.onChange({ target: { value: "1" } });
		await render();
	} catch { /* ignore */ }
	check("Top slider limits to top N and sorts by that metric", rows().length === 1 && rows()[0].includes("m1"), JSON.stringify(rows().map((r) => r.slice(0, 24))));

	let rangeError;
	try {
		metricSelect()?.props.onChange({ target: { value: "speed" } });
		await render();
	} catch (e) { rangeError = e; }
	check("selecting speed value shows a dual-thumb range", rangeError === undefined && rangeInputs().length === 2 && textOf(lastTree).includes("0 – 100"), rangeError?.message ?? JSON.stringify(rangeInputs().map((r) => r.props)));
	try {
		minRange()?.props.onChange({ target: { value: "80" } });
		await render();
	} catch { /* ignore */ }
	check("speed range hides slow models", rows().length === 1 && rows()[0].includes("m1") && textOf(lastTree).includes("80 – 100"), JSON.stringify(rows().length));
	try {
		metricSelect()?.props.onChange({ target: { value: "speed" } });
		await render();
		maxRange()?.props.onChange({ target: { value: "50" } });
		await render();
	} catch { /* ignore */ }
	check("upper thumb limits the range", rows().length === 1 && rows()[0].includes("m2") && textOf(lastTree).includes("0 – 50"), JSON.stringify(rows().length));

	const resetBtn = () => findAll(lastTree, (n) => n.type === "button" && textOf(n) === "重置筛选")[0];
	try { resetBtn()?.props.onClick(); await render(); } catch { /* ignore */ }
	check("reset clears metric ranges", rows().length === 2 && metricSelect()?.props.value === "none", String(rows().length));

	let bestError;
	try {
		metricSelect()?.props.onChange({ target: { value: "speedBest" } });
		await render();
	} catch (e) { bestError = e; }
	check("speed best preset opens an editable 80-100 range", bestError === undefined && metricSelect()?.props.value === "speedBest" && rangeInputs().length === 2 && textOf(lastTree).includes("80 – 100") && rows().length === 1 && rows()[0].includes("m1"), bestError?.message ?? JSON.stringify(rows().map((r) => r.slice(0, 24))));
	try { resetBtn()?.props.onClick(); await render(); } catch { /* ignore */ }

	let autoError;
	try {
		const autoBtn = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "机选最优")[0];
		autoBtn?.props.onClick();
		await render();
	} catch (e) { autoError = e; }
	const actionRow = findAll(lastTree, (n) => n.type === "div" && n.props?.className === "lb-btn-row").find((row) => textOf(row).includes("机选最优") && textOf(row).includes("一键勾选免费") && textOf(row).includes("全部关闭思考"));
	check("auto best sits in the top bulk action row", actionRow !== undefined, String(autoError ?? ""));
	check("auto best picks score Top 10", autoError === undefined && metricSelect()?.props.value === "scoreTop" && textOf(lastTree).includes("Top 10") && rows()[0]?.includes("m1"), autoError?.message ?? JSON.stringify(rows().map((r) => r.slice(0, 24))));
	try { resetBtn()?.props.onClick(); await render(); } catch { /* ignore */ }
	check("reset clears filters", rows().length === 2, String(rows().length));

	const freeSelect = findAll(lastTree, (n) => n.type === "select" && findAll(n, (o) => o.type === "option" && textOf(o) === "只看免费").length === 1)[0];
	try { freeSelect?.props.onChange({ target: { value: "free" } }); await render(); } catch { /* ignore */ }
	check("free filter keeps only free models", rows().length === 1 && rows()[0].includes("m1"), JSON.stringify(rows().map((r) => r.slice(0, 20))));
	try { resetBtn()?.props.onClick(); await render(); } catch { /* ignore */ }

	const bulkStart = requests.length;
	let bulkError;
	try {
		const paidOff = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "一键取消付费")[0];
		await paidOff?.props.onClick();
		await render();
		await render();
	} catch (e) { bulkError = e; }
	const hideReq = requests.slice(bulkStart).find((r) => r.action === "update-settings");
	check("untick all paid hides non-free models", bulkError === undefined && Array.isArray(hideReq?.body?.hiddenModelIds) && hideReq.body.hiddenModelIds.includes("openai/m2") && !hideReq.body.hiddenModelIds.includes("openai/m1"), bulkError?.message ?? JSON.stringify(hideReq?.body));

	// Final tab bulk buttons: hide the free model first, then "tick all free" unhides it.
	status.hiddenModelIds = ["openai/m1"];
	status.catalogVisible = [entryPaid];
	try {
		const refreshBtn = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "刷新")[0];
		await refreshBtn?.props.onClick();
		await render();
		await render();
		const finalTab = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "最终提供")[0];
		finalTab?.props.onClick();
		await render();
		const freeOn = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "一键勾选免费")[0];
		check("final tab has bulk free button", freeOn !== undefined);
		const freeStart = requests.length;
		await freeOn?.props.onClick();
		await render();
		await render();
		const showReq = requests.slice(freeStart).find((r) => r.action === "update-settings");
		check("tick all free unhides free models", Array.isArray(showReq?.body?.hiddenModelIds) && !showReq.body.hiddenModelIds.includes("openai/m1"), JSON.stringify(showReq?.body));
	} catch (error) {
		check("final tab bulk free buttons work", false, error.message);
	}

	// Thinking-effort controls on the upstream tab.
	status.catalogVisible = [entry, entryPaid, entryGroup];
	status.hiddenModelIds = [];
	try {
		const refresh = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "刷新")[0];
		await refresh?.props.onClick();
		await render();
		await render();
		const upstreamTab = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "上游模型")[0];
		upstreamTab?.props.onClick();
		await render();
	} catch { /* ignore */ }
	const thinkSelects = findAll(lastTree, (n) => n.type === "select" && String(n.props?.className ?? "").includes("lb-thinking"));
	check("model rows have a thinking select", thinkSelects.length === 2, String(thinkSelects.length));
	const m1Select = thinkSelects.find((s) => s.props?.value === "high");
	check("configured model shows its thinking default", m1Select !== undefined && findAll(m1Select, (o) => o.type === "option").some((o) => textOf(o).includes("Low · 基础档")), JSON.stringify(thinkSelects.map((s) => s.props?.value)));
	check("unconfigured model shows not offered", thinkSelects.some((s) => s.props?.value === ""));
	const thinkStart = requests.length;
	let thinkError;
	try {
		m1Select?.props.onChange({ target: { value: "medium" } });
		await render();
		await render();
	} catch (error) { thinkError = error; }
	const thinkReq = requests.slice(thinkStart).find((r) => r.action === "update-settings");
	check("changing thinking default sends base levels", thinkError === undefined && JSON.stringify(thinkReq?.body?.thinking?.["openai/m1"]) === JSON.stringify({ levels: ["off", "low", "medium", "high"], default: "medium" }) && thinkReq?.body?.thinking?.["openai/m2"] === undefined, thinkError?.message ?? JSON.stringify(thinkReq?.body));

	const onStart = requests.length;
	let thinkBulkError;
	try {
		const onBtn = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "全部开启思考（基础档）")[0];
		await onBtn?.props.onClick();
		await render();
		await render();
	} catch (error) { thinkBulkError = error; }
	const onReq = requests.slice(onStart).find((r) => r.action === "update-settings");
	check("bulk thinking on sets base levels on every model", thinkBulkError === undefined && onReq?.body?.thinking?.["openai/m2"]?.levels?.length === 4 && onReq?.body?.thinking?.["openai/m1"]?.levels?.length === 4 && onReq?.body?.thinking?.["openai/m1"]?.default === undefined, thinkBulkError?.message ?? JSON.stringify(onReq?.body));
	const offStart = requests.length;
	try {
		const offBtn = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "全部关闭思考")[0];
		await offBtn?.props.onClick();
		await render();
		await render();
	} catch { /* ignore */ }
	const offReq = requests.slice(offStart).find((r) => r.action === "update-settings");
	check("bulk thinking off clears model configs", offReq !== undefined && Object.keys(offReq?.body?.thinking ?? {}).length === 0, JSON.stringify(offReq?.body));

	status.hiddenModelIds = [];
	status.catalogVisible = [entry];
}

// ------------------------------------------------------------ groups: thinking
{
	await clickTab("groups");
	const text = textOf(lastTree);
	check("group list shows the thinking chip", text.includes("g1") && text.includes("思考 High"), text.slice(0, 700));
	let editError;
	try {
		const editBtn = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "编辑")[0];
		await editBtn?.props.onClick();
		await render();
	} catch (error) { editError = error; }
	const formText = textOf(lastTree);
	check("group form has a thinking select", editError === undefined && formText.includes("思考强度") && formText.includes("跟随成员") && formText.includes("不提供"), editError?.message ?? formText.slice(0, 900));
	const groupThink = findAll(lastTree, (n) => n.type === "select" && findAll(n, (o) => o.type === "option" && textOf(o) === "跟随成员").length === 1)[0];
	check("group thinking shows its explicit config", groupThink?.props?.value === "high", String(groupThink?.props?.value));
	const saveStart = requests.length;
	let groupError;
	try {
		groupThink?.props?.onChange({ target: { value: "medium" } });
		await render();
		const saveBtn = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "保存模型组")[0];
		await saveBtn?.props?.onClick();
		await render();
		await render();
	} catch (error) { groupError = error; }
	const saveReq = requests.slice(saveStart).find((r) => r.action === "save-groups");
	check("group thinking is saved", groupError === undefined && JSON.stringify(saveReq?.body?.groups?.[0]?.thinking) === JSON.stringify({ levels: ["off", "low", "medium", "high"], default: "medium" }), groupError?.message ?? JSON.stringify(saveReq?.body?.groups?.[0]));
}

// ------------------------------------------------------------ check-in tab
{
	await clickTab("checkin");
	const text = textOf(lastTree);
	check("checkin tab lists only signed-in check-in accounts", text.includes("已登录的签到服务") && text.includes("Trae") && text.includes("Qoder") && text.includes("豆包") && text.includes("WorkBuddy") && text.includes("WPS 灵犀") && text.includes("智谱清言"), text.slice(0, 1200));
	check("checkin tab hides services that are not signed in or configured", !text.includes("商汤小浣熊") && !text.includes("LobsterAI") && !text.includes("QuWork"), text.slice(0, 1600));
	check("service list shows sign-in state and account hints", text.includes("本机已登录") && text.includes("1 个账号") && text.includes("本机安装并登录 Trae 后自动签到") && text.includes("今日已签") && text.includes("失败"), text.slice(0, 1800));
	check("checkin tab shows streak, advice and credits", text.includes("连续 3 天") && text.includes("重新授权即可") && text.includes("+100 积分"), text.slice(0, 900));
	check("checkin page keeps only the services and DIY cards", findAll(lastTree, (n) => n.type === "div" && n.props?.className === "lb-card").length === 2, String(findAll(lastTree, (n) => n.type === "div" && n.props?.className === "lb-card").length));
	check("results are folded into the service list", text.includes("Qoder（小号）") && text.includes("Codex") && text.includes("其他签到结果") && text.includes("我的签到"), text.slice(0, 1200));
	check("account modules are no longer inline", !text.includes("Qoder 账号") && !text.includes("豆包账号") && !text.includes("wps_sid") && findAll(lastTree, (n) => n.type === "button" && textOf(n) === "浏览器登录").length === 0, text.slice(0, 1000));

	// One-click detection triggers the host's local detection and refreshes the list.
	const detectBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "检测本机登录");
	check("checkin page has the one-click local detect button", detectBtn !== undefined);
	let detectError;
	try { await detectBtn?.props.onClick(); await render(); } catch (error) { detectError = error; }
	check("checking local sign-in calls detect-local", detectError === undefined && requests.some((r) => r.action === "detect-local" && r.body !== undefined && (r.body.ids === undefined || r.body.ids.length === 0)), detectError?.message);

	const addCheckinBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "增加签到");
	check("add check-in button present", addCheckinBtn !== undefined);
	let addOpenError;
	try { addCheckinBtn?.props.onClick(); await render(); } catch (error) { addOpenError = error; }
	const picker = findAll(lastTree, (n) => n.type === "div" && n.props?.role === "dialog")[0];
	const pickerText = textOf(picker ?? {});
	const pickerSearch = findAll(picker ?? {}, (n) => n.type === "input")[0];
	check("add check-in opens the vendor picker modal", addOpenError === undefined && picker !== undefined && String(picker.props?.className ?? "").includes("lb-picker-modal") && pickerText.includes("只列出支持签到的厂商") && pickerSearch?.props?.placeholder === "搜索签到厂商", addOpenError?.message ?? pickerText.slice(0, 500));
	const pickerRows = () => findAll(lastTree, (n) => n.type === "li" && n.props?.className === "lb-picker-row");
	check("check-in picker lists all check-in vendors (including not signed in)", pickerRows().length === 9 && pickerText.includes("商汤小浣熊") && pickerText.includes("QuWork") && !pickerText.includes("OpenAI") && !pickerText.includes("Claude"), String(pickerRows().length));
	try {
		const search = findAll(picker, (n) => n.type === "input")[0];
		search?.props?.onChange({ target: { value: "浣熊" } });
		await render();
	} catch { /* ignore */ }
	check("check-in picker search filters vendors", pickerRows().length === 1 && textOf(pickerRows()[0]).includes("商汤小浣熊"), String(pickerRows().length));
	try {
		const currentPicker = findAll(lastTree, (n) => n.type === "div" && n.props?.role === "dialog")[0];
		const search = findAll(currentPicker ?? {}, (n) => n.type === "input")[0];
		search?.props?.onChange({ target: { value: "" } });
		await render();
	} catch { /* ignore */ }
	const lingxiRow = findAll(lastTree, (n) => n.type === "li" && n.props?.className === "lb-picker-row" && textOf(n).includes("WPS 灵犀"))[0];
	const pickLingxi = findAll(lingxiRow ?? {}, (n) => n.type === "button").find((b) => textOf(b) === "接入");
	check("check-in picker rows have a connect button", pickLingxi !== undefined);
	let pickError;
	try { pickLingxi?.props.onClick(); await render(); } catch (error) { pickError = error; }
	const detail = findAll(lastTree, (n) => n.type === "div" && n.props?.role === "dialog")[0];
	const detailText = textOf(detail ?? {});
	check("picking a check-in vendor opens its detail dialog", pickError === undefined && detailText.includes("增加签到：WPS 灵犀") && detailText.includes("在 lingxi.wps.cn 登录后复制 wps_sid") && detailText.includes("主号"), pickError?.message ?? detailText.slice(0, 800));
	const addBtn = findAll(detail ?? {}, (n) => n.type === "button").find((b) => textOf(b) === "添加");
	check("manual account add button present", addBtn !== undefined);
	let addError;
	try { await addBtn?.props.onClick(); await render(); } catch (error) { addError = error; }
	check("adding a manual account calls checkin-add-manual", addError === undefined && requests.some((r) => r.action === "checkin-add-manual" && r.body?.kind === "lingxi"), addError?.message ?? JSON.stringify(requests.slice(-3)));
	const closeDetail = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "关闭" && n.props?.className !== "lb-modal-x")[0];
	try { closeDetail?.props.onClick(); await render(); } catch { /* ignore */ }
	check("check-in detail dialog closes", findAll(lastTree, (n) => n.props?.role === "dialog").length === 0);

	// Local services show their detected channels and can be re-detected from the dialog.
	const addCheckinBtn2 = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "增加签到");
	try { addCheckinBtn2?.props.onClick(); await render(); } catch { /* ignore */ }
	const traeRow = findAll(lastTree, (n) => n.type === "li" && n.props?.className === "lb-picker-row" && textOf(n).includes("Trae"))[0];
	const pickTrae = findAll(traeRow ?? {}, (n) => n.type === "button").find((b) => textOf(b) === "接入");
	try { pickTrae?.props.onClick(); await render(); } catch { /* ignore */ }
	const localDetail = findAll(lastTree, (n) => n.type === "div" && n.props?.role === "dialog")[0];
	const localDetailText = textOf(localDetail ?? {});
	check("local check-in vendor shows detected channels", localDetailText.includes("增加签到：Trae") && localDetailText.includes("本机登录状态") && localDetailText.includes("Trae CN") && localDetailText.includes("客户端"), localDetailText.slice(0, 800));
	const detectTrae = findAll(localDetail ?? {}, (n) => n.type === "button").find((b) => textOf(b) === "检测本机登录");
	let detectTraeError;
	try { await detectTrae?.props.onClick(); await render(); } catch (error) { detectTraeError = error; }
	check("vendor dialog detects only that vendor", detectTraeError === undefined && requests.some((r) => r.action === "detect-local" && Array.isArray(r.body?.ids) && r.body.ids.includes("trae")), detectTraeError?.message);
	const closeLocal = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "关闭" && n.props?.className !== "lb-modal-x")[0];
	try { closeLocal?.props.onClick(); await render(); } catch { /* ignore */ }

	const runBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "全部签到");
	check("checkin run button present", runBtn !== undefined);
	let runError;
	try { await runBtn?.props.onClick(); await render(); } catch (error) { runError = error; }
	check("running check-in does not throw", runError === undefined, runError?.message);
}

// ------------------------------------------------------------ settings tab
{
	await clickTab("settings");
	const settingsText = textOf(lastTree);
	check("settings page has no check-in & quota card", !settingsText.includes("签到与额度") && !settingsText.includes("签到、账号与自定义签到服务已移到"), settingsText.slice(0, 800));
}

// ------------------------------------------------- AI-generated model group
{
	await clickTab("groups");
	const aiBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "AI 生成模型组");
	check("AI generate group button present", aiBtn !== undefined);
	let openError;
	try { aiBtn?.props.onClick(); await render(); } catch (error) { openError = error; }
	const configText = textOf(lastTree);
	check("AI group preset config page shown", openError === undefined && configText.includes("AI 生成模型组") && configText.includes("最多成员数") && configText.includes("生成并勾选模型"), configText.slice(0, 500));
	const genBtn = findAll(lastTree, (n) => n.type === "button").find((b) => textOf(b) === "生成并勾选模型");
	check("AI generate button present", genBtn !== undefined);
	let genError;
	try { await genBtn?.props.onClick(); await render(); await render(); } catch (error) { genError = error; }
	const afterGen = textOf(lastTree);
	check("AI generation fills the edit form", genError === undefined && afterGen.includes("code-group") && afterGen.includes("保存模型组"), genError?.message ?? afterGen.slice(0, 700));
	const nameInput = findAll(lastTree, (n) => n.type === "input" && n.props?.value === "code-group")[0];
	check("AI-generated name is filled in", nameInput !== undefined);
	const memberLabel = findAll(lastTree, (n) => n.type === "label" && textOf(n).includes("OpenAI · m1"))[0];
	const memberCheck = findAll(memberLabel, (n) => n.type === "input")[0];
	check("AI-generated member is ticked", memberCheck?.props?.checked === true, JSON.stringify(memberCheck?.props ?? {}));
}

// ------------------------------------------------------ action banner placement
{
	await clickTab("models");
	heldAction = "refresh-models";
	const refresh = findAll(lastTree, (n) => n.type === "button" && textOf(n) === "刷新")[0];
	refresh?.props.onClick();
	await render();
	const all = findAll(lastTree, () => true);
	const header = all.find((n) => n.type === "div" && n.props?.className === "lb-head");
	const banner = findAll(header ?? {}, (n) => n.type === "div" && String(n.props?.className ?? "").includes("lb-banner") && textOf(n).includes("正在处理"))[0];
	check("working banner replaces the header subtitle", banner !== undefined && !findAll(lastTree, (n) => n.props?.className === "lb-sub").length && !textOf(header ?? {}).includes("万能厂商接入"), textOf(header ?? {}).slice(0, 300));
	releaseHeld?.();
	await render();
	await render();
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
