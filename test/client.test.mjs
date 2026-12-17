// Load the client bundle the way the host does, with stub React + services,
// and assert it registers the settings section / icon / plugin page.
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const bundlePath = join(dirname(dirname(fileURLToPath(import.meta.url))), "lib", "client.js");
const code = await readFile(bundlePath, "utf8");

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name, detail ?? ""); }
};

// ---- minimal React stub ------------------------------------------------
const created = [];
function createElement(type, props, ...children) {
  const el = { type, props: props ?? {}, children: children.flat() };
  created.push(el);
  return el;
}
const React = {
  createElement,
  useState(initial) { return [typeof initial === "function" ? initial() : initial, () => {}]; },
  useEffect() {},
  useMemo(fn) { return fn(); },
  useRef(v) { return { current: v }; },
  useCallback(fn) { return fn; },
  Fragment: "Fragment"
};

// ---- module loader -----------------------------------------------------
const registrations = [];
const styles = [];
const fakeDocument = {
  head: { appendChild(node) { styles.push(node); } },
  createElement(tag) { return { tagName: tag, dataset: {}, set textContent(v) { this._t = v; }, get textContent() { return this._t; } }; },
  querySelector() { return null; }
};

let factoryRef;
const loader = {
  load({ id, factory }) { factoryRef = { id, factory }; }
};

const localeMessages = {};
const slots = [];
const context = {
  effect(fn) { const d = fn(); return d; },
  locale: {
    // Both service overloads: (ns, {zh, en}) and (ns, locale, dict).
    register(namespace, localeOrMessages, dict) {
      const target = localeMessages[namespace] ?? (localeMessages[namespace] = {});
      if (typeof localeOrMessages === "string") target[localeOrMessages] = dict;
      else Object.assign(target, localeOrMessages);
      return () => {};
    },
    subscribe() { return () => {}; },
    bind(namespace) {
      return (key) => localeMessages[namespace]?.zh?.[key] ?? key;
    }
  },
  slots: {
    inject(name, fn) { fn(); },
    register(spec, component) {
      slots.push({ spec, component });
      return () => {};
    }
  }
};

globalThis.__ModuleLoader__ = loader;
globalThis.document = fakeDocument;
globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true }) });
globalThis.setInterval = () => ({ unref() {} });
globalThis.clearInterval = () => {};

// The bundle is a classic script; run it with a `require` shim in scope.
const fn = new Function("require", "globalThis", `${code}\n;return undefined;`);
fn((id) => { if (id === "react") return React; throw new Error(`unexpected require: ${id}`); }, globalThis);

check("loader.load called with package id", factoryRef?.id === "@zjk01/dsh-connect-all", factoryRef?.id);
check("factory exported", typeof factoryRef?.factory === "function");

const module = factoryRef.factory((id) => { if (id === "react") return React; throw new Error(`unexpected require: ${id}`); });
check("module injects slots+locale", Array.isArray(module.inject) && module.inject.includes("slots") && module.inject.includes("locale"), JSON.stringify(module.inject));
check("module has apply", typeof module.apply === "function");

module.apply(context);

check("locale registered", localeMessages["dsh-connect-all"] !== undefined);
const zh = localeMessages["dsh-connect-all"]?.zh ?? {};
const en = localeMessages["dsh-connect-all"]?.en ?? {};
check("zh locale has tabs", ["tabOverview","tabProviders","tabModels","tabGroups","tabSettings"].every((k) => typeof zh[k] === "string"), Object.keys(zh).length + " keys");
check("en locale has tabs", ["tabOverview","tabProviders","tabModels","tabGroups","tabSettings"].every((k) => typeof en[k] === "string"), Object.keys(en).length + " keys");
const zhKeys = Object.keys(zh).sort();
const enKeys = Object.keys(en).sort();
check("zh/en key sets match", JSON.stringify(zhKeys) === JSON.stringify(enKeys),
  `only zh: ${zhKeys.filter((k) => !en[k]).join(",")} | only en: ${enKeys.filter((k) => !zh[k]).join(",")}`);

const names = slots.map((s) => s.spec.name);
check("settings.section registered", names.includes("settings.section"), names.join(","));
check("settings.section.icon registered", names.includes("settings.section.icon"));
check("plugins.bundle.config registered", names.includes("plugins.bundle.config"));
check("section id is bare plugin name", slots.find((s) => s.spec.name === "settings.section")?.spec.id === "dsh-connect-all");
check("style injected", styles.length === 1 && styles[0].tagName === "style");
check("style has lb- classes", typeof styles[0].textContent === "string" && styles[0].textContent.includes(".lb-tab"));
check("page fits the settings panel and scrolls inside the active tab", typeof styles[0].textContent === "string" && styles[0].textContent.includes(".lb-page {") && styles[0].textContent.includes("height: 100%") && styles[0].textContent.includes(".lb-page > .lb-panel") && styles[0].textContent.includes("overflow-y: auto"));

// ---- render the panel with a fake status snapshot ----------------------
const panel = slots.find((s) => s.spec.name === "settings.section").component;
const t = (key) => zh[key] ?? key;
const snapshot = {
  ok: true, enabled: true, bridgeReady: true,
  upstream: { baseUrl: "http://127.0.0.1:3001", v1: "http://127.0.0.1:3001/v1", reachable: false, modelsCount: 0, error: "ECONNREFUSED" },
  db: { found: true, path: "C:/fl/server/data/freeapi.db", searched: [], unifiedKeyFound: true, groups: [] },
  providers: {
    freellmapi: [{ platform: "deepseek", displayName: "DeepSeek", keys: 2, enabledKeys: 2, statuses: { ok: 2 }, models: 3, enabledModels: 3 }],
    extra: [{ id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", enabled: true, models: [], hasApiKey: true, apiKeyMasked: "gsk_…abcd" }],
  },
  catalog: [
    { wire: "auto", displayName: "Auto", kind: "auto", ownedBy: "freellmapi", contextWindow: 128000, available: true },
    { wire: "auto:fast", displayName: "Fast", kind: "chain", ownedBy: "freellmapi", available: true },
    { wire: "mock-a", displayName: "Mock A", kind: "model", ownedBy: "deepseek", available: true },
    { wire: "groq/llama", displayName: "Groq · Llama", kind: "extra", ownedBy: "groq", available: true },
    { wire: "g1", displayName: "g1", kind: "group", ownedBy: "local-group", strategy: "best_of", available: true }
  ],
  catalogVisible: [
    { wire: "auto", displayName: "Auto", kind: "auto", ownedBy: "freellmapi", available: true },
    { wire: "g1", displayName: "g1", kind: "group", ownedBy: "local-group", strategy: "best_of", available: true }
  ],
  hiddenModelIds: ["auto:fast"],
  groups: [{ name: "g1", description: "组", strategy: "best_of", models: ["mock-a", "groq/llama"], enabled: true }],
  settings: {
    enabled: true, baseUrl: "http://127.0.0.1:3001", freellmapiHome: "", dbPath: "",
    hiddenModelIds: ["auto:fast"], groups: [{ name: "g1", description: "组", strategy: "best_of", models: ["mock-a"], enabled: true }],
    judgeModel: "", synthPrompt: "", hasApiKey: false, apiKeyMasked: "",
    extraProviders: [{ id: "groq", name: "Groq", baseUrl: "https://api.groq.com/openai/v1", enabled: true, models: [], hasApiKey: true, apiKeyMasked: "gsk_…abcd" }]
  },
  counts: { upstream: 3, extra: 1, groups: 1, visible: 2, hidden: 1 }
};

function renderTree(node, depth = 0) {
  if (node === null || node === undefined || node === false) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map((n) => renderTree(n, depth)).join("");
  if (typeof node.type === "function") {
    // Render function components with their props.
    const out = node.type({ ...node.props, children: node.children });
    return renderTree(out, depth + 1);
  }
  const kids = node.children.length > 0 ? node.children : (node.props?.children !== undefined ? [node.props.children] : []);
  const inner = kids.map((k) => renderTree(k, depth + 1)).join("");
  return inner;
}

const panelTree = panel({ t });
const panelHtml = renderTree(panelTree);
check("panel renders", panelHtml.includes("连接一切") && panelHtml.includes("概览"), panelHtml.slice(0, 120));
check("panel shows all tabs", ["概览", "厂商", "模型", "免费池", "模型组", "签到", "设置"].every((label) => panelHtml.includes(label)), panelHtml.slice(0, 200));
check("panel drops the old subtitle", !panelHtml.includes("万能厂商接入 · 本地登录"), panelHtml.slice(0, 120));
check("no raw undefined/NaN in output", !/undefined|NaN|\[object Object\]/.test(panelHtml), panelHtml.match(/undefined|NaN|\[object Object\]/g)?.join(","));

const icon = slots.find((s) => s.spec.name === "settings.section.icon").component;
const iconTree = icon({ size: 18, active: true });
const iconHtml = renderTree(iconTree);
check("icon renders data URI", iconHtml.includes("data:image/svg+xml") || JSON.stringify(iconTree).includes("data:image/svg+xml"), JSON.stringify(iconTree).slice(0, 120));

const pluginPage = slots.find((s) => s.spec.name === "plugins.bundle.config").component;
check("plugin page renders", renderTree(pluginPage({ t })).includes("连接一切"));

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
