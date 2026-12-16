// Host-free integration test for lib/index.js: a fake Cordis ctx + webServer,
// then drive the real status/action handlers over real HTTP.
import { createServer } from "node:http";
import { mkdtemp, rm, readFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name, detail ?? ""); }
};

const home = await mkdtemp(join(tmpdir(), "flapi-host-"));
process.env.DSH_HOME = home;

const { prepare } = await import("./prepare.mjs");
const copy = await prepare();
const { apply, name: pluginName, inject } = await import(`file:///${copy.dir}/lib/index.js`);

check("plugin exports bare name", pluginName === "dsh-connect-freellmapi", pluginName);
check("plugin injects llm", Array.isArray(inject) && inject.includes("llm"), JSON.stringify(inject));

// ---------------------------------------------------------------- fake host
const routes = new Map();
const disposers = [];
let releaseCount = 0;
const adapters = [];
const modelsByProvider = new Map();
/** Set once route-check reports it, so the stub stream drives the real bridge. */
let bridgeBase = "";

const webServer = {
  register(route) {
    routes.set(route.path, route);
    return () => routes.delete(route.path);
  }
};

const ctx = {
  logger: { info() {}, warn() {}, error() {} },
  effect(fn) { const d = fn(); if (typeof d === "function") disposers.push(d); return () => {}; },
  inject(_services, fn) { fn({ webServer, effect: ctx.effect }); },
  llm: {
    registerAdapter(providers, adapter) {
      adapters.push({ providers, adapter });
      const release = () => {};
      release.replace = () => { releaseCount += 1; };
      return release;
    },
    async listModels(provider) {
      const adapter = adapters.at(-1)?.adapter;
      if (!adapter) return [];
      return adapter.listModels(provider);
    },
    async *stream(options) {
      // Exercise the plugin's real bridge rather than a canned reply.
      const response = await fetch(`${bridgeBase}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: options.model, messages: [{ role: "user", content: "ping" }], stream: false })
      });
      const payload = await response.json();
      const text = payload?.choices?.[0]?.message?.content ?? "";
      yield { type: "text-delta", index: 0, text };
    }
  }
};

apply(ctx);
check("status route registered", routes.has("/plugins/dsh-connect-freellmapi/status"));
check("action route registered", routes.has("/plugins/dsh-connect-freellmapi/action"));
check("adapter registered for freellmapi", adapters.some((a) => a.providers.includes("freellmapi")));

// ---------------------------------------------------------------- mock upstream
const upstreamRequests = [];
const upstream = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString("utf8");
  let body = {}; try { body = JSON.parse(raw || "{}"); } catch {}
  if (req.method === "POST") upstreamRequests.push({ url: req.url, body, auth: req.headers.authorization });
  if (req.method === "GET" && req.url.startsWith("/v1/models")) {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ object: "list", data: [
      { id: "auto", object: "model", name: "Auto", owned_by: "freellmapi", context_window: 128000 },
      { id: "auto:fast", object: "model", name: "Fast", owned_by: "freellmapi" },
      { id: "deepseek:deepseek-chat", object: "model", name: "DeepSeek Chat", owned_by: "freellmapi", context_window: 128000 },
      { id: "groq:llama", object: "model", name: "Llama", owned_by: "freellmapi" }
    ] }));
    return;
  }
  if (req.method === "POST" && req.url.startsWith("/v1/chat/completions")) {
    if (body.model === "auto" && JSON.stringify(body.messages ?? []).includes("【回答")) {
      const wantsNumber = JSON.stringify(body.messages).includes("只输出一个整数");
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ id: "j", object: "chat.completion", model: "auto", choices: [{ index: 0, message: { role: "assistant", content: wantsNumber ? "1" : "SYNTH" }, finish_reason: "stop" }] }));
      return;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: "c", object: "chat.completion", model: body.model, choices: [{ index: 0, message: { role: "assistant", content: `OK:${body.model}` }, finish_reason: "stop" }] }));
    return;
  }
  res.statusCode = 404; res.end("no");
});
await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
const upstreamBase = `http://127.0.0.1:${upstream.address().port}`;

// ---------------------------------------------------------------- fake plugin HTTP host
const plugin = createServer(async (req, res) => {
  const path = new URL(req.url, "http://127.0.0.1").pathname;
  const route = routes.get(path);
  if (!route) { res.statusCode = 404; res.end("not found"); return; }
  await route.handler(req, res);
});
await new Promise((r) => plugin.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${plugin.address().port}`;

const call = async (path, init) => {
  const res = await fetch(`${base}${path}`, init);
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = undefined; }
  return { status: res.status, body, text };
};
const action = (name, payload) => call(`/plugins/dsh-connect-freellmapi/action?action=${encodeURIComponent(name)}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload ?? {})
});

// ---------------------------------------------------------------- status
{
  const r = await call("/plugins/dsh-connect-freellmapi/status");
  check("status 200", r.status === 200 && r.body?.ok === true, r.text.slice(0, 200));
  check("status provider id", r.body?.provider === "freellmapi");
  check("status enabled by default", r.body?.enabled === true);
  check("status has no plaintext key", !/fla-mock|sk-/.test(r.text), r.text.slice(0, 200));
  check("status reports db search paths", Array.isArray(r.body?.db?.searched) && r.body.db.searched.length > 0);
}

// ---------------------------------------------------------------- settings + catalog
{
  const r = await action("update-settings", { baseUrl: upstreamBase, apiKey: "fla-test-key" });
  check("update-settings ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("update-settings masks key", r.body?.settings?.apiKeyMasked === "fla-…-key", JSON.stringify(r.body?.settings));
  check("update-settings flags hasApiKey", r.body?.settings?.hasApiKey === true);

  const s = await call("/plugins/dsh-connect-freellmapi/status");
  check("catalog loaded from upstream", (s.body?.counts?.upstream ?? 0) === 4, JSON.stringify(s.body?.counts));
  check("upstream reachable", s.body?.upstream?.reachable === true);
  check("catalog marks auto kind", s.body?.catalog?.find((e) => e.wire === "auto")?.kind === "auto");
  check("catalog marks chain kind", s.body?.catalog?.find((e) => e.wire === "auto:fast")?.kind === "chain");
  check("adapter announced models", releaseCount > 0, String(releaseCount));
}

// ---------------------------------------------------------------- hide a model
{
  const r = await action("update-settings", { hiddenModelIds: ["auto:fast"] });
  check("hidden model saved", r.status === 200, r.text.slice(0, 200));
  const s = await call("/plugins/dsh-connect-freellmapi/status");
  check("hidden removed from visible", !(s.body?.catalogVisible ?? []).some((e) => e.wire === "auto:fast"));
  check("hidden counted", (s.body?.counts?.hidden ?? 0) === 1, JSON.stringify(s.body?.counts));
  await action("update-settings", { hiddenModelIds: [] });
}

// ---------------------------------------------------------------- model groups
{
  const r = await action("save-groups", { groups: [
    { name: "coding", description: "组", strategy: "best_of", models: ["deepseek:deepseek-chat", "groq:llama"], enabled: true },
    { name: "bad name!", models: ["x"] },
    { name: "empty", models: [] }
  ] });
  check("save-groups ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("invalid groups dropped", r.body?.groups?.length === 1 && r.body.groups[0].name === "coding", JSON.stringify(r.body?.groups));
  const s = await call("/plugins/dsh-connect-freellmapi/status");
  check("group in catalog", s.body?.catalog?.some((e) => e.wire === "coding" && e.kind === "group"));
  check("group counted", (s.body?.counts?.groups ?? 0) === 1, JSON.stringify(s.body?.counts));
  check("group exposes strategy", s.body?.catalog?.find((e) => e.wire === "coding")?.strategy === "best_of");
}

// ---------------------------------------------------------------- extra providers + masked key retention
{
  const r = await action("save-providers", { providers: [
    { id: "groq2", name: "Groq 2", baseUrl: upstreamBase, apiKey: "gsk-secret-key-1234", models: ["m1"], enabled: true }
  ] });
  check("save-providers ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("extra provider masked in response", /gsk-…1234/.test(JSON.stringify(r.body?.settings)), JSON.stringify(r.body?.settings?.extraProviders));

  // Send the masked value back (as the UI does) and confirm the real key survives.
  const masked = r.body.settings.extraProviders[0];
  const r2 = await action("save-providers", { providers: [{ ...masked, enabled: false }] });
  check("save-providers with masked key ok", r2.status === 200, r2.text.slice(0, 200));
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-freellmapi", "settings.json"), "utf8"));
  check("real key retained after masked save", raw.extraProviders[0].apiKey === "gsk-secret-key-1234", JSON.stringify(raw.extraProviders));
  check("enabled flag updated", raw.extraProviders[0].enabled === false);

  const s = await call("/plugins/dsh-connect-freellmapi/status");
  check("disabled extra provider contributes no models", !(s.body?.catalog ?? []).some((e) => e.kind === "extra"));
}

// ---------------------------------------------------------------- AI import (rules only; AI call may fail)
{
  const r = await action("ai-import", { text: "DEEPSEEK_API_KEY=sk-1234567890abcdefghijklmnop\nGROQ_API_KEY=gsk_abcdefghijklmnopqrstuvwxyz" });
  check("ai-import ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("ai-import rule hits", (r.body?.ruleCount ?? 0) >= 2, JSON.stringify({ rule: r.body?.ruleCount, ai: r.body?.aiCount }));
  check("ai-import never returns plaintext keys", !/sk-1234567890abcdefghijklmnop|gsk_abcdefghijklmnopqrstuvwxyz/.test(r.text), r.text.slice(0, 400));
  check("ai-import returns a preview token", typeof r.body?.token === "string" && r.body.token.length > 0);
  check("ai-import returns masked previews", (r.body?.providers ?? []).length >= 2 && r.body.providers.every((p) => typeof p.keyHint === "string" && p.keyHint.includes("…")), JSON.stringify(r.body?.providers));

  const applied = await action("apply-import", { token: r.body.token });
  check("apply-import ok", applied.status === 200 && applied.body?.ok === true, applied.text.slice(0, 300));
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-freellmapi", "settings.json"), "utf8"));
  const deepseek = raw.extraProviders.find((p) => p.id === "deepseek");
  check("apply-import stored the real key", deepseek?.apiKey === "sk-1234567890abcdefghijklmnop", JSON.stringify(raw.extraProviders.map((p) => [p.id, p.apiKey?.slice(0, 6)])));
  const again = await action("apply-import", { token: r.body.token });
  check("apply-import token is one-shot", again.status === 400 && again.body?.ok === false, again.text.slice(0, 200));
}

// ---------------------------------------------------------------- route-check / self-test
{
  const r = await action("route-check");
  check("route-check ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 200));
  check("route-check bridge ready", r.body?.bridgeReady === true);
  bridgeBase = r.body?.baseUrl ?? "";
  check("bridge base url captured", bridgeBase.startsWith("http://127.0.0.1:"), bridgeBase);
}
{
  const r = await action("test-model", { model: "deepseek:deepseek-chat" });
  check("test-model ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("test-model reply through bridge", r.body?.reply === "OK:deepseek:deepseek-chat", JSON.stringify(r.body));
}
{
  const r = await action("test-model", { model: "coding" });
  check("test-model on group (best_of) ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("group best_of answered via bridge", r.body?.reply === "OK:deepseek:deepseek-chat" || r.body?.reply === "OK:groq:llama", JSON.stringify(r.body));
}


// ---------------------------------------------------------------- discovery
{
  // Universal discovery: environment variables and any credential file under
  // the scanned roots. No client product is named anywhere.
  process.env.DEEPSEEK_API_KEY = "sk-" + "a".repeat(32);
  delete process.env.GROQ_API_KEY;
  const r = await action("discover-providers");
  check("discover-providers ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("discover finds env vendor", (r.body?.providers ?? []).some((p) => p.id === "deepseek" && p.source === "env"), JSON.stringify(r.body?.providers?.map((p) => [p.id, p.source])));
  check("discover never returns plaintext keys", !new RegExp("a{32}").test(r.text), r.text.slice(0, 400));
  check("discover masks keys", (r.body?.providers ?? []).filter((p) => p.hasKey).every((p) => p.keyHint.includes("…")), JSON.stringify(r.body?.providers?.map((p) => p.keyHint)));
  check("discover reports scanned count", typeof r.body?.scanned === "number", String(r.body?.scanned));

  const ids = (r.body?.providers ?? []).filter((p) => p.source === "env").map((p) => p.id);
  const imported = await action("import-discovered", { ids });
  check("import-discovered ok", imported.status === 200 && imported.body?.ok === true, imported.text.slice(0, 300));
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-freellmapi", "settings.json"), "utf8"));
  check("discovered provider stored with real key", raw.extraProviders.some((p) => p.id === "deepseek" && p.apiKey === "sk-" + "a".repeat(32)), JSON.stringify(raw.extraProviders.map((p) => p.id)));
  delete process.env.DEEPSEEK_API_KEY;
}

// ---------------------------------------------------------------- browser sign-in
{
  const started = await action("start-signin", { vendor: "deepseek" });
  check("start-signin ok", started.status === 200 && started.body?.ok === true, started.text.slice(0, 300));
  check("start-signin returns a session id", typeof started.body?.id === "string" && started.body.id.length > 0);
  check("start-signin exposes redirect url", typeof started.body?.redirectUrl === "string" && started.body.redirectUrl.startsWith("http://127.0.0.1:"), String(started.body?.redirectUrl));

  const polled = await action("poll-signin", { id: started.body.id });
  check("poll-signin ok", polled.status === 200 && polled.body?.ok === true, polled.text.slice(0, 200));
  check("poll-signin not ready yet", polled.body?.ready === false);

  // The user pastes the token instead of waiting for the redirect.
  const finished = await action("finish-signin", { id: started.body.id, token: "sk-pasted-" + "b".repeat(30) });
  check("finish-signin ok", finished.status === 200 && finished.body?.ok === true, finished.text.slice(0, 300));
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-freellmapi", "settings.json"), "utf8"));
  check("sign-in stored the token", raw.extraProviders.some((p) => p.id === "deepseek" && p.apiKey === "sk-pasted-" + "b".repeat(30)), JSON.stringify(raw.extraProviders.map((p) => [p.id, p.apiKey?.slice(0, 8)])));

  const again = await action("poll-signin", { id: started.body.id });
  check("sign-in session retired", again.status === 400, again.text.slice(0, 200));

  const bad = await action("start-signin", { vendor: "not-a-vendor" });
  check("start-signin rejects unknown vendor", bad.status === 400 && bad.body?.ok === false);
}

// ---------------------------------------------------------------- quota & check-in
{
  const quotas = await action("refresh-quotas");
  check("refresh-quotas ok", quotas.status === 200 && quotas.body?.ok === true, quotas.text.slice(0, 300));
  check("refresh-quotas returns a map", typeof quotas.body?.quotas === "object", JSON.stringify(quotas.body?.quotas));

  const checkin = await action("run-checkin");
  check("run-checkin ok", checkin.status === 200 && checkin.body?.ok === true, checkin.text.slice(0, 300));
  check("run-checkin reports state", Array.isArray(checkin.body?.checkin?.results), JSON.stringify(checkin.body?.checkin));

  const status = await call("/plugins/dsh-connect-freellmapi/status");
  check("status exposes vendors", Array.isArray(status.body?.vendors) && status.body.vendors.length >= 20, String(status.body?.vendors?.length));
  check("status flags checkin capability", status.body?.vendors?.every((v) => typeof v.canCheckin === "boolean"));
  check("status exposes checkin state", status.body?.checkin !== undefined);
}

// ---------------------------------------------------------------- preset add flow
{
  const status = await call("/plugins/dsh-connect-freellmapi/status");
  check("status exposes preset catalogue", Array.isArray(status.body?.presets) && status.body.presets.length >= 90, String(status.body?.presets?.length));
  check("status hides hidden presets", (status.body?.presets ?? []).every((p) => p.hidden !== true));

  const unknown = await action("add-provider", { preset: "not-a-preset", apiKey: "k" });
  check("add-provider rejects unknown preset", unknown.status === 400 && unknown.body?.ok === false, unknown.text.slice(0, 200));

  const presetWithUrl = (status.body?.presets ?? []).find((p) => p.keyless !== true);
  const missingKey = await action("add-provider", { preset: presetWithUrl.id, apiKey: "" });
  check("add-provider requires a key for keyed vendors", missingKey.status === 400 && missingKey.body?.ok === false, missingKey.text.slice(0, 200));

  const added = await action("add-provider", {
    preset: "openai",
    apiKey: "sk-" + "9".repeat(40),
    baseUrl: upstreamBase
  });
  check("add-provider ok", added.status === 200 && added.body?.ok === true, added.text.slice(0, 300));
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-freellmapi", "settings.json"), "utf8"));
  check("add-provider stored the vendor", raw.extraProviders.some((p) => p.id === "openai" && p.apiKey === "sk-" + "9".repeat(40)), JSON.stringify(raw.extraProviders.map((p) => p.id)));
  check("add-provider keeps the given base url", raw.extraProviders.find((p) => p.id === "openai")?.baseUrl === upstreamBase, raw.extraProviders.find((p) => p.id === "openai")?.baseUrl);
}

// ---------------------------------------------------------------- session import
{
  const detected = await action("detect-sessions");
  check("detect-sessions ok", detected.status === 200 && detected.body?.ok === true, detected.text.slice(0, 300));
  check("detect-sessions never leaks plaintext", !new RegExp("d{32}").test(detected.text), detected.text.slice(0, 400));

  const imported = await action("import-session", {});
  check("import-session ok", imported.status === 200 && imported.body?.ok === true, imported.text.slice(0, 300));
  check("import-session reports a list", Array.isArray(imported.body?.imported), JSON.stringify(imported.body?.imported));
}

// ---------------------------------------------------------------- DB read (with groups + providers)
{
  const dbDir = join(home, "fl", "server", "data");
  await mkdir(dbDir, { recursive: true });
  const dbPath = join(dbDir, "freeapi.db");
  const db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  db.exec("CREATE TABLE api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT, status TEXT, enabled INTEGER DEFAULT 1)");
  db.exec("CREATE TABLE models (id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT, model_id TEXT, display_name TEXT, enabled INTEGER DEFAULT 1, context_window INTEGER)");
  db.prepare("INSERT INTO settings VALUES (?,?)").run("unified_api_key", "fla-from-db");
  db.prepare("INSERT INTO settings VALUES (?,?)").run("custom_model_groups", JSON.stringify([{ name: "fl-native", models: ["x"], strategy: "random", enabled: true }]));
  db.prepare("INSERT INTO api_keys (platform,status,enabled) VALUES (?,?,?)").run("deepseek", "ok", 1);
  db.prepare("INSERT INTO models (platform,model_id,display_name,enabled,context_window) VALUES (?,?,?,?,?)").run("deepseek", "deepseek-chat", "DeepSeek Chat", 1, 128000);
  db.close();

  const r = await action("update-settings", { freellmapiHome: join(home, "fl"), apiKey: "" });
  check("update-settings with home ok", r.status === 200, r.text.slice(0, 200));
  const s = await call("/plugins/dsh-connect-freellmapi/status");
  check("db found via home", s.body?.db?.found === true, JSON.stringify(s.body?.db));
  check("db providers listed", (s.body?.providers?.freellmapi ?? []).some((p) => p.platform === "deepseek"), JSON.stringify(s.body?.providers?.freellmapi));
  check("db unified key picked up", s.body?.db?.unifiedKeyFound === true);
  check("db native groups shown", (s.body?.db?.groups ?? []).some((g) => g.name === "fl-native"), JSON.stringify(s.body?.db?.groups));
  check("db group not exposed as local group", !(s.body?.groups ?? []).some((g) => g.name === "fl-native"));
}

// ---------------------------------------------------------------- disabled provider
{
  const r = await action("update-settings", { enabled: false });
  check("disable ok", r.status === 200, r.text.slice(0, 200));
  const s = await call("/plugins/dsh-connect-freellmapi/status");
  check("disabled reported", s.body?.enabled === false);
  check("disabled reason present", typeof s.body?.capabilities?.reason === "string" && s.body.capabilities.reason.length > 0);
  const t = await action("test-model", { model: "auto" });
  check("test-model refused when disabled", t.status === 400 && t.body?.ok === false, t.text.slice(0, 200));
  await action("update-settings", { enabled: true });
}

// ---------------------------------------------------------------- unknown action
{
  const r = await action("nope");
  check("unknown action 400", r.status === 400 && r.body?.ok === false);
  const g = await call("/plugins/dsh-connect-freellmapi/action");
  check("GET action rejected 405", g.status === 405, String(g.status));
}

// ---------------------------------------------------------------- cleanup
for (const d of disposers) { try { d(); } catch {} }
await new Promise((r) => plugin.close(r));
await new Promise((r) => upstream.close(r));
await copy.cleanup();
await rm(home, { recursive: true, force: true });

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
