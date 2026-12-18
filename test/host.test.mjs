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
// Local detection must not read the machine running the tests: point it at an
// empty home and skip PATH scanning / browser cookie databases.
process.env.DSH_CONNECT_LOCAL_HOME = join(home, "localhome");
process.env.DSH_CONNECT_LOCAL_NO_COMMANDS = "1";
process.env.DSH_CONNECT_LOCAL_NO_BROWSERS = "1";
// Model metadata is fetched from the public FreeLLMAPI catalogue in production;
// tests turn it off by default and point it at the fake upstream when needed.
process.env.DSH_CONNECT_META_URL = "off";

const { prepare } = await import("./prepare.mjs");
const copy = await prepare();
const { apply, name: pluginName, inject } = await import(`file:///${copy.dir}/lib/index.js`);

check("plugin exports bare name", pluginName === "dsh-connect-all", pluginName);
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
        body: JSON.stringify({ model: options.model, messages: options.messages ?? [{ role: "user", content: "ping" }], stream: false })
      });
      const payload = await response.json().catch(() => undefined);
      if (!response.ok) {
        yield { type: "text-delta", index: 0, text: `HTTP_${response.status}_${JSON.stringify(payload).slice(0, 120)}` };
        return;
      }
      const text = payload?.choices?.[0]?.message?.content ?? "";
      yield { type: "text-delta", index: 0, text };
    }
  }
};

apply(ctx);
check("status route registered", routes.has("/plugins/dsh-connect-all/status"));
check("action route registered", routes.has("/plugins/dsh-connect-all/action"));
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
      { id: "m1", object: "model", name: "DeepSeek Chat", owned_by: "freellmapi", context_window: 128000 },
      { id: "m2", object: "model", name: "Llama", owned_by: "freellmapi" }
    ] }));
    return;
  }
  if (req.method === "GET" && req.url.startsWith("/v1/latest")) {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({
      version: "test",
      generatedAt: "2026-12-16T00:00:00.000Z",
      models: [
        { platform: "openai", modelId: "m1", displayName: "DeepSeek Chat", sizeLabel: "Frontier", intelligenceRank: 5, speedRank: 1 },
        { platform: "openai", modelId: "m2", displayName: "Llama", sizeLabel: "Small", intelligenceRank: 50, speedRank: 10 }
      ]
    }));
    return;
  }
  if (req.method === "POST" && req.url.startsWith("/v1/chat/completions")) {
    {
      const promptText = (body.messages ?? []).map((m) => Array.isArray(m.content) ? m.content.map((c) => c.text ?? "").join("") : String(m.content ?? "")).join("\n");
      if (promptText.includes("模型组")) {
        const listed = promptText.match(/^- ([A-Za-z0-9._:\/-]+)/m);
        const wire = listed ? listed[1] : "openai/m1";
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ id: "g", object: "chat.completion", model: body.model, choices: [{ index: 0, message: { role: "assistant", content: JSON.stringify({ name: "ai-code", description: "写代码", strategy: "random", models: [wire] }) }, finish_reason: "stop" }] }));
        return;
      }
    }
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
const action = (name, payload) => call(`/plugins/dsh-connect-all/action?action=${encodeURIComponent(name)}`, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload ?? {})
});

{
  const r = await call("/plugins/dsh-connect-all/status");
  check("status 200", r.status === 200 && r.body?.ok === true, r.text.slice(0, 200));
  check("status provider id", r.body?.provider === "freellmapi");
  check("status enabled by default", r.body?.enabled === true);
  check("status has no plaintext key", !/sk-test-key|gsk-secret/.test(r.text), r.text.slice(0, 200));
  // FreeLLMAPI is no longer a core service: no db scan, no upstream gateway block.
  check("status has no gateway db block", r.body?.db === undefined);
  check("status has no upstream block", r.body?.upstream === undefined);
  check("status lists the preset catalogue", Array.isArray(r.body?.presets) && r.body.presets.length > 40, String(r.body?.presets?.length));
  check("FreeLLMAPI is just a preset", (r.body?.presets ?? []).some((p) => p.id === "freellmapi"));
}

// ---------------------------------------------------------------- providers + catalog
{
  // Connect a provider by hand; it is the only way models appear now.
  const r = await action("add-provider", {
    preset: "openai",
    apiKey: "sk-test-key-1234567890",
    baseUrl: upstreamBase
  });
  check("add-provider ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));

  const s = await call("/plugins/dsh-connect-all/status");
  check("catalog has provider models", (s.body?.counts?.extra ?? 0) > 0, JSON.stringify(s.body?.counts));
  check("adapter announced models", releaseCount > 0, String(releaseCount));
}

// ---------------------------------------------------------------- hide a model
{
  const s0 = await call("/plugins/dsh-connect-all/status");
  const target = (s0.body?.catalog ?? []).find((e) => e.kind === "extra")?.wire;
  check("found a model to hide", typeof target === "string", target);
  const r = await action("update-settings", { hiddenModelIds: [target] });
  check("hidden model saved", r.status === 200, r.text.slice(0, 200));
  const s = await call("/plugins/dsh-connect-all/status");
  check("hidden removed from visible", !(s.body?.catalogVisible ?? []).some((e) => e.wire === target));
  check("hidden counted", (s.body?.counts?.hidden ?? 0) === 1, JSON.stringify(s.body?.counts));
  await action("update-settings", { hiddenModelIds: [] });
}
// ---------------------------------------------------------------- model groups
{
  const r = await action("save-groups", { groups: [
    { name: "coding", description: "组", strategy: "best_of", models: ["openai/m1", "openai/m2"], enabled: true },
    { name: "bad name!", models: ["x"] },
    { name: "empty", models: [] }
  ] });
  check("save-groups ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("invalid groups dropped", r.body?.groups?.length === 1 && r.body.groups[0].name === "coding", JSON.stringify(r.body?.groups));
  const s = await call("/plugins/dsh-connect-all/status");
  check("group in catalog", s.body?.catalog?.some((e) => e.wire === "coding" && e.kind === "group"));
  check("group counted", (s.body?.counts?.groups ?? 0) === 1, JSON.stringify(s.body?.counts));
  check("group exposes strategy", s.body?.catalog?.find((e) => e.wire === "coding")?.strategy === "best_of");
}
// ---------------------------------------------------------------- thinking effort
{
  let r = await action("update-settings", { thinking: {
    "openai/m1": { levels: ["off", "low", "high"], default: "high" },
    "openai/m2": { levels: ["high", "off", "low", "medium"], default: "low" },
    bad: { levels: "x" }
  } });
  check("update-settings thinking ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  let st = await call("/plugins/dsh-connect-all/status");
  check("status exposes normalized thinking settings", st.body?.settings?.thinking?.["openai/m1"]?.default === "high" && st.body?.settings?.thinking?.["openai/m2"]?.default === "low" && st.body?.settings?.thinking?.bad === undefined, JSON.stringify(st.body?.settings?.thinking));
  const m1 = (st.body?.catalog ?? []).find((e) => e.wire === "openai/m1");
  const m2 = (st.body?.catalog ?? []).find((e) => e.wire === "openai/m2");
  check("catalog entries carry thinking config", JSON.stringify(m1?.thinking) === JSON.stringify({ levels: ["off", "low", "high"], default: "high" }) && JSON.stringify(m2?.thinking) === JSON.stringify({ levels: ["off", "low", "medium", "high"], default: "low" }), JSON.stringify({ m1: m1?.thinking, m2: m2?.thinking }));
  const inherited = (st.body?.catalog ?? []).find((e) => e.wire === "coding");
  check("groups inherit the levels all members share", JSON.stringify(inherited?.thinking) === JSON.stringify({ levels: ["off", "low", "high"] }), JSON.stringify(inherited?.thinking));

  r = await action("save-groups", { groups: [{ name: "coding", strategy: "best_of", models: ["openai/m1", "openai/m2"], enabled: true, thinking: { levels: ["off", "high"], default: "high" } }] });
  check("save-groups keeps thinking", r.status === 200 && r.body?.groups?.[0]?.thinking?.default === "high", JSON.stringify(r.body?.groups));
  st = await call("/plugins/dsh-connect-all/status");
  check("explicit group thinking overrides inheritance", JSON.stringify((st.body?.catalog ?? []).find((e) => e.wire === "coding")?.thinking) === JSON.stringify({ levels: ["off", "high"], default: "high" }));

  r = await action("save-groups", { groups: [{ name: "coding", strategy: "best_of", models: ["openai/m1", "openai/m2"], enabled: true, thinking: { levels: [] } }] });
  check("save-groups keeps explicit opt-out", JSON.stringify(r.body?.groups?.[0]?.thinking) === JSON.stringify({ levels: [] }), JSON.stringify(r.body?.groups));
  st = await call("/plugins/dsh-connect-all/status");
  const optedOut = (st.body?.catalog ?? []).find((e) => e.wire === "coding");
  check("an opted-out group advertises no thinking", Array.isArray(optedOut?.thinking?.levels) && optedOut.thinking.levels.length === 0, JSON.stringify(optedOut?.thinking));

  await action("update-settings", { thinking: { "openai/m1": { levels: ["low", "high"], default: "high" } } });
  await action("save-groups", { groups: [{ name: "coding", description: "组", strategy: "best_of", models: ["openai/m1", "openai/m2"], enabled: true }] });
  st = await call("/plugins/dsh-connect-all/status");
  const partial = (st.body?.catalog ?? []).find((e) => e.wire === "coding");
  check("a group with an unconfigured member inherits no levels", partial?.thinking === undefined, JSON.stringify(partial?.thinking));

  await action("update-settings", { thinking: {
    "openai/m1": { levels: ["off", "low", "high"], default: "high" },
    "openai/m2": { levels: ["off", "low", "medium", "high"], default: "low" }
  } });
  st = await call("/plugins/dsh-connect-all/status");
  const auto = (st.body?.catalog ?? []).find((e) => e.wire === "coding");
  check("group inheritance follows thinking settings changes", JSON.stringify(auto?.thinking) === JSON.stringify({ levels: ["off", "low", "high"] }), JSON.stringify(auto?.thinking));
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-all", "settings.json"), "utf8"));
  check("thinking config is persisted normalized", raw.thinking?.["openai/m1"]?.default === "high" && raw.thinking?.["openai/m2"]?.levels?.length === 4, JSON.stringify(raw.thinking));
}
// ---------------------------------------------------------------- extra providers + masked key retention
{
  const r = await action("save-providers", { providers: [
    { id: "groq2", name: "Groq 2", baseUrl: upstreamBase, apiKey: "gsk-secret-key-1234", models: ["m1"], enabled: true }
  ] });
  check("save-providers ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("extra provider masked in response", /gsk-…1234/.test(JSON.stringify(r.body?.settings)), JSON.stringify(r.body?.settings?.extraProviders));

  // Send the masked value back (as the UI does) and confirm the real key survives.
  const masked = r.body.settings.extraProviders.find((p) => p.id === "groq2");
  const r2 = await action("save-providers", { providers: [{ ...masked, enabled: false }] });
  check("save-providers with masked key ok", r2.status === 200, r2.text.slice(0, 200));
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-all", "settings.json"), "utf8"));
  check("real key retained after masked save", raw.extraProviders.find((p) => p.id === "groq2")?.apiKey === "gsk-secret-key-1234", JSON.stringify(raw.extraProviders.map((p) => p.id)));
  check("enabled flag updated", raw.extraProviders[0].enabled === false);

  const s = await call("/plugins/dsh-connect-all/status");
  check("disabled extra provider contributes no models", !(s.body?.catalog ?? []).some((e) => e.kind === "extra"));
}

// ---------------------------------------------------------------- AI import (rules only; AI call may fail)
{
  const r = await action("ai-import", { text: "DEEPSEEK_API_KEY=sk-1234567890abcdefghijklmnop\nGROQ_API_KEY=gsk_abcdefghijklmnopqrstuvwxyz" });
  check("ai-import ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("ai-import parses deterministically", (r.body?.providers ?? []).length >= 2 && r.body?.aiUsed === false, JSON.stringify({ method: r.body?.method, n: (r.body?.providers ?? []).length }));
  check("ai-import never returns plaintext keys", !/sk-1234567890abcdefghijklmnop|gsk_abcdefghijklmnopqrstuvwxyz/.test(r.text), r.text.slice(0, 400));
  check("ai-import returns a preview token", typeof r.body?.token === "string" && r.body.token.length > 0);
  check("ai-import returns masked previews", (r.body?.providers ?? []).length >= 2 && r.body.providers.every((p) => typeof p.keyHint === "string" && p.keyHint.includes("…")), JSON.stringify(r.body?.providers));

  const applied = await action("apply-import", { token: r.body.token });
  check("apply-import ok", applied.status === 200 && applied.body?.ok === true, applied.text.slice(0, 300));
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-all", "settings.json"), "utf8"));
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
  // Reconnect the mock provider: earlier blocks imported real vendors that are
  // unreachable here, so this block needs a provider it can actually reach.
  await action("add-provider", { preset: "openai", apiKey: "sk-test-1234567890", baseUrl: upstreamBase });
  const st = await call("/plugins/dsh-connect-all/status");
  const target = (st.body?.catalog ?? []).find((e) => e.kind === "extra")?.wire;
  check("a provider model exists to test", typeof target === "string", JSON.stringify((st.body?.catalog ?? []).map((e) => e.wire)));
  const r = await action("test-model", { model: target });
  check("test-model ok", r.status === 200 && r.body?.ok === true, "reply=" + JSON.stringify(r.body?.reply) + " raw=" + r.text.slice(0, 200));
  check("test-model reply through bridge", typeof r.body?.reply === "string" && r.body.reply.startsWith("OK:"), JSON.stringify(r.body));
}
{
  const r = await action("test-model", { model: "coding" });
  check("test-model on group (best_of) ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("group best_of answered via bridge", typeof r.body?.reply === "string" && r.body.reply.startsWith("OK:"), JSON.stringify(r.body));
}
// ---------------------------------------------------------------- AI model group
{
  const r = await action("ai-generate-group", { purpose: "写代码", limit: 2 });
  check("ai-generate-group ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  check("ai-generate-group uses the model's answer", r.body?.aiUsed === true, r.text.slice(0, 600));
  check("ai-generate-group suggests usable models", Array.isArray(r.body?.group?.models) && r.body.group.models.length > 0 && r.body.group.models.length <= 2, JSON.stringify(r.body?.group));
  check("ai-generated name is safe", /^[A-Za-z0-9._-]+$/.test(String(r.body?.group?.name ?? "")), String(r.body?.group?.name));
  const st = await call("/plugins/dsh-connect-all/status");
  const wires = new Set((st.body?.catalog ?? []).map((entry) => entry.wire));
  check("ai-generated members come from the catalogue", (r.body?.group?.models ?? []).every((wire) => wires.has(wire)), JSON.stringify({ models: r.body?.group?.models, wires: [...wires] }));
  const bad = await action("ai-generate-group", { limit: 0 });
  check("ai-generate-group works without a purpose", bad.status === 200 && bad.body?.ok === true && Array.isArray(bad.body?.group?.models), bad.text.slice(0, 300));
}

// ---------------------------------------------------------------- model metrics
{
  process.env.DSH_CONNECT_META_URL = `${upstreamBase}/v1/latest`;
  const r = await action("refresh-models");
  check("refresh-models ok", r.status === 200 && r.body?.ok === true, r.text.slice(0, 300));
  const st = await call("/plugins/dsh-connect-all/status");
  check("status reports model metadata source", st.body?.modelMeta?.models === 2 && typeof st.body.modelMeta.fetchedAt === "number", JSON.stringify(st.body?.modelMeta));
  const m1 = (st.body?.catalog ?? []).find((e) => e.wire === "openai/m1");
  const m2 = (st.body?.catalog ?? []).find((e) => e.wire === "openai/m2");
  check("metrics attach to catalog entries", typeof m1?.metrics === "object" && typeof m2?.metrics === "object", JSON.stringify(m1));
  check("intelligence and speed come from the catalogue", (m1?.metrics?.intel ?? 0) > (m2?.metrics?.intel ?? 0) && (m1?.metrics?.speed ?? 0) > (m2?.metrics?.speed ?? 0), JSON.stringify({ m1: m1?.metrics, m2: m2?.metrics }));
  check("score is 0..100", typeof m1?.metrics?.score === "number" && m1.metrics.score >= 0 && m1.metrics.score <= 100, String(m1?.metrics?.score));
  check("exact free-catalogue match marks free with credits 0", m1?.metrics?.free === true && m1?.metrics?.credits === 0, JSON.stringify(m1?.metrics));
  const before = m1?.metrics?.calls7 ?? 0;
  const probe = await action("test-model", { model: "openai/m1" });
  check("test-model after metrics ok", probe.status === 200 && probe.body?.ok === true, probe.text.slice(0, 200));
  const st2 = await call("/plugins/dsh-connect-all/status");
  const m1b = (st2.body?.catalog ?? []).find((e) => e.wire === "openai/m1");
  check("bridge calls recorded as activity", (m1b?.metrics?.calls7 ?? 0) > before, JSON.stringify({ before, after: m1b?.metrics }));
  check("bridge success rate reported", m1b?.metrics?.reliability === 100, JSON.stringify(m1b?.metrics));
  const group = (st2.body?.catalog ?? []).find((e) => e.wire === "coding");
  check("group metrics aggregate members", (group?.metrics?.members ?? 0) >= 1 && typeof group?.metrics?.score === "number", JSON.stringify(group?.metrics));
  process.env.DSH_CONNECT_META_URL = "off";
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
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-all", "settings.json"), "utf8"));
  check("discovered provider stored with real key", raw.extraProviders.some((p) => p.id === "deepseek" && p.apiKey === "sk-" + "a".repeat(32)), JSON.stringify(raw.extraProviders.map((p) => p.id)));
  delete process.env.DEEPSEEK_API_KEY;
}

// ---------------------------------------------------------------- engine sign-in
{
  // A key-only source must refuse the browser flow (that is the point of the guard).
  const refused = await action("start-signin", { vendor: "deepseek" });
  check("key-only source refuses web auth", refused.status === 400 && refused.body?.ok === false, refused.text.slice(0, 200));
  // OAuth / subscription sources are driven by the bundled engine. In this
  // sandbox the engine binary is absent, so the refusal must be explicit
  // instead of pretending to open a browser page.
  const started = await action("start-signin", { vendor: "codex" });
  check("engine source reports why the engine could not start", started.status === 400 && /内置引擎未运行/.test(String(started.body?.error ?? started.text)) && /未安装引擎二进制/.test(String(started.body?.error ?? started.text)) && !/「引擎」标签/.test(String(started.body?.error ?? started.text)), started.text.slice(0, 300));
  const bad = await action("start-signin", { vendor: "not-a-vendor" });
  check("start-signin rejects unknown vendor", bad.status === 400 && bad.body?.ok === false);
  const missing = await action("poll-signin", { id: "no-such-session" });
  check("poll-signin rejects unknown session", missing.status === 400 && missing.body?.ok === false);
  const noCallback = await action("engine-callback", { id: "no-such-session", redirectUrl: "http://127.0.0.1/x" });
  check("engine-callback rejects unknown session", noCallback.status === 400 && noCallback.body?.ok === false);
}

// ---------------------------------------------------------------- local detection
{
  const detected = await action("detect-local");
  check("detect-local ok", detected.status === 200 && detected.body?.ok === true, detected.text.slice(0, 300));
  check("detect-local returns a list", Array.isArray(detected.body?.local), JSON.stringify(detected.body).slice(0, 160));
  const empty = await action("detect-local", { ids: ["trae", "qoder", "doubao"] });
  check("detect-local accepts a selected batch", empty.status === 200 && Array.isArray(empty.body?.local), empty.text.slice(0, 200));
  check("detect-local only returns the requested ids", (empty.body?.local ?? []).every((entry) => ["trae", "qoder", "doubao"].includes(entry.id)), JSON.stringify(empty.body?.local?.map((e) => e.id)));
  const status = await call("/plugins/dsh-connect-all/status");
  check("status exposes local detection", Array.isArray(status.body?.local), JSON.stringify(status.body?.local).slice(0, 160));
  check("status reports engine management state", typeof status.body?.engine?.management === "boolean", JSON.stringify(status.body?.engine));
  const presetCodex = (status.body?.presets ?? []).find((p) => p.id === "codex");
  check("engine presets carry the engine provider id", presetCodex?.engineProvider === "codex", JSON.stringify(presetCodex));
}

// ---------------------------------------------------------------- quota & check-in
{
  const quotas = await action("refresh-quotas");
  check("refresh-quotas ok", quotas.status === 200 && quotas.body?.ok === true, quotas.text.slice(0, 300));
  check("refresh-quotas returns a map", typeof quotas.body?.quotas === "object", JSON.stringify(quotas.body?.quotas));

  const checkin = await action("run-checkin");
  check("run-checkin ok", checkin.status === 200 && checkin.body?.ok === true, checkin.text.slice(0, 300));
  check("run-checkin reports state", Array.isArray(checkin.body?.checkin?.results), JSON.stringify(checkin.body?.checkin));

  const status = await call("/plugins/dsh-connect-all/status");
  check("status exposes vendors", Array.isArray(status.body?.vendors) && status.body.vendors.length >= 20, String(status.body?.vendors?.length));
  check("status flags checkin capability", status.body?.vendors?.every((v) => typeof v.canCheckin === "boolean"));
  check("status exposes checkin state", status.body?.checkin !== undefined);
}

// ---------------------------------------------------------------- preset add flow
{
  const status = await call("/plugins/dsh-connect-all/status");
  check("status exposes preset catalogue", Array.isArray(status.body?.presets) && status.body.presets.length >= 40, String(status.body?.presets?.length));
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
  const raw = JSON.parse(await readFile(join(home, "state", "dsh-connect-all", "settings.json"), "utf8"));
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

// ---------------------------------------------------------------- check-in management
{
  const auto = await action("checkin-set-auto", { on: false });
  check("checkin-set-auto off ok", auto.status === 200 && auto.body?.ok === true, auto.text.slice(0, 200));
  const s1 = await call("/plugins/dsh-connect-all/status");
  check("checkin auto flag reflected", s1.body?.checkin?.auto === false, JSON.stringify(s1.body?.checkin?.auto));
  const addManual = await action("checkin-add-manual", { kind: "lingxi", fields: { wps_sid: "wps-sid-" + "z".repeat(24) }, name: "主号" });
  check("checkin-add-manual ok", addManual.status === 200 && addManual.body?.ok === true, addManual.text.slice(0, 300));
  const s2 = await call("/plugins/dsh-connect-all/status");
  const lingxi = (s2.body?.checkin?.manual ?? []).find((k) => k.id === "lingxi");
  check("status lists manual account without secret", lingxi?.accounts?.some((a) => a.name === "主号") && !s2.text.includes("wps-sid-" + "z".repeat(24)), JSON.stringify(lingxi));
  const badManual = await action("checkin-add-manual", { kind: "lingxi", fields: {} });
  check("checkin-add-manual validates required fields", badManual.status === 400 && badManual.body?.ok === false, badManual.text.slice(0, 200));
  const addQ = await action("checkin-add-qoder", { pat: "pat-qoder-" + "q".repeat(30), region: "cn", name: "小号" });
  check("checkin-add-qoder ok", addQ.status === 200 && addQ.body?.ok === true, addQ.text.slice(0, 300));
  const addD = await action("checkin-add-doubao", { cookie: "sessionid=abc123; uid_tt=xyz", name: "豆包" });
  check("checkin-add-doubao ok", addD.status === 200 && addD.body?.ok === true, addD.text.slice(0, 300));
  const s3 = await call("/plugins/dsh-connect-all/status");
  check("status lists qoder and doubao accounts without secrets", (s3.body?.checkin?.qoders ?? []).some((q) => q.name === "小号") && (s3.body?.checkin?.doubaos ?? []).some((d) => d.name === "豆包") && !s3.text.includes("pat-qoder-" + "q".repeat(30)) && !s3.text.includes("sessionid=abc123"), JSON.stringify({ q: s3.body?.checkin?.qoders, d: s3.body?.checkin?.doubaos }));
  const customDef = JSON.stringify({ id: "my_site", name: "My Site", short: "My", color: "#123456", unit: "积分", checkin: { method: "POST", url: "https://example.invalid/checkin", headers: { cookie: "{{cookie}}" } }, successPath: "code", successValue: 0 });
  const imp = await action("checkin-import-custom", { text: customDef });
  check("checkin-import-custom ok", imp.status === 200 && imp.body?.ok === true, imp.text.slice(0, 300));
  const s4 = await call("/plugins/dsh-connect-all/status");
  check("status lists custom service and prompt", (s4.body?.checkin?.custom ?? []).some((c) => c.id === "my_site") && typeof s4.body?.checkin?.prompt === "string" && s4.body.checkin.prompt.length > 0, JSON.stringify(s4.body?.checkin?.custom));
	const services = s4.body?.checkin?.services ?? [];
	check("checkin services list every built-in", services.length >= 15 && ["trae", "doubao", "xiaohuanxiong", "lobsterai", "chatglm", "quwork"].every((id) => services.some((s) => s.id === id)), JSON.stringify(services.map((s) => s.id)));
	check("checkin services carry state, how-to and availability", services.every((s) => typeof s.labelZh === "string" && typeof s.hintZh === "string" && typeof s.how === "string" && typeof s.local === "boolean" && typeof s.accounts === "number" && typeof s.readyAccounts === "number" && typeof s.loggedIn === "boolean" && "state" in s), JSON.stringify(services[0]));
	check("service list counts configured accounts", (services.find((s) => s.id === "lingxi")?.accounts ?? 0) === 1 && (services.find((s) => s.id === "doubao")?.accounts ?? 0) === 1, JSON.stringify({ lingxi: services.find((s) => s.id === "lingxi"), doubao: services.find((s) => s.id === "doubao") }));
	check("configured check-in accounts count as logged in", services.find((s) => s.id === "lingxi")?.loggedIn === true && (services.find((s) => s.id === "doubao")?.readyAccounts ?? 0) >= 1);
	check("unconfigured services are not marked logged in", services.find((s) => s.id === "xiaohuanxiong")?.loggedIn === false && services.find((s) => s.id === "my_site")?.loggedIn === false, JSON.stringify({ xhx: services.find((s) => s.id === "xiaohuanxiong"), custom: services.find((s) => s.id === "my_site") }));
	check("custom services are listed too", services.some((s) => s.id === "my_site" && s.custom === true), JSON.stringify(services.filter((s) => s.custom === true)));
	const addCustom = await action("checkin-add-manual", { kind: "my_site", fields: { cookie: "custom-cookie-value" }, name: "站点号" });
	check("checkin-add-manual works for a custom service", addCustom.status === 200 && addCustom.body?.ok === true, addCustom.text.slice(0, 300));
	const s5 = await call("/plugins/dsh-connect-all/status");
	const mySite = (s5.body?.checkin?.services ?? []).find((s) => s.id === "my_site");
	check("a configured custom service becomes logged in and ready", mySite?.loggedIn === true && mySite?.accounts >= 1 && mySite?.readyAccounts >= 1, JSON.stringify(mySite));
  const del = await action("checkin-delete-custom", { id: "my_site" });
  check("checkin-delete-custom ok", del.status === 200 && del.body?.ok === true, del.text.slice(0, 200));
  const lingxiId = lingxi?.accounts?.[0]?.id;
  if (lingxiId) {
    const rem = await action("checkin-remove-manual", { kind: "lingxi", id: lingxiId });
    check("checkin-remove-manual ok", rem.status === 200 && rem.body?.ok === true, rem.text.slice(0, 200));
  }
  const scan = await action("checkin-scan-doubao", {});
  check("checkin-scan-doubao respects the test guard", scan.status === 200 && Array.isArray(scan.body?.added), scan.text.slice(0, 200));
  await action("checkin-set-auto", { on: true });
}

// ---------------------------------------------------------------- disabled provider
{
  const r = await action("update-settings", { enabled: false });
  check("disable ok", r.status === 200, r.text.slice(0, 200));
  const s = await call("/plugins/dsh-connect-all/status");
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
  const g = await call("/plugins/dsh-connect-all/action");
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






