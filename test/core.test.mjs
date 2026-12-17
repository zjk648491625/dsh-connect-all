// Local unit/integration tests for dsh-connect-all (no DSH host needed).
import { createServer } from "node:http";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";

const libDir = join(dirname(dirname(fileURLToPath(import.meta.url))), "lib");
const lib = `${pathToFileURL(libDir).href}/`;
const { parseConfigText, entriesToProviders, parseAiEntries, buildAiImportPrompt, normalizeExtraProviders } = await import(lib + "extra.js");
const { readDbConfig, fetchModels, v1Url, completionText } = await import(lib + "freellmapi.js");
const { startChatBridge } = await import(lib + "chat.js");
const { normalizeGroup, normalizeGroups } = await import(lib + "settings.js");

let passed = 0, failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name, detail ?? ""); }
}

// ---------------------------------------------------------------- rule parser
console.log("== parseConfigText ==");
{
  const text = [
    "# my keys",
    "DEEPSEEK_API_KEY=sk-1234567890abcdefghijklmnop",
    "SILICONFLOW_API_KEY=sk-abcdefghijklmnopqrstuvwxyz123456",
    "GROQ_API_KEY=gsk_abcdefghijklmnopqrstuvwxyz",
    "openrouter: sk-or-v1-0123456789abcdef0123456789abcdef",
    "随便写的：智谱 key 是 0123456789abcdef0123456789abcdef01234567"
  ].join("\n");
  const entries = parseConfigText(text);
  console.log("  entries:", entries.map((e) => `${e.vendor} ${e.apiKey.slice(0, 8)}… ${e.baseUrl}`));
  check("deepseek found", entries.some((e) => e.vendor === "deepseek" && e.apiKey.startsWith("sk-1234")));
  check("groq found", entries.some((e) => e.vendor === "groq"));
  check("openrouter found", entries.some((e) => e.vendor === "openrouter" && e.apiKey.startsWith("sk-or-")));
  check("zhipu from keyword", entries.some((e) => e.vendor === "zhipu"));
  const providers = entriesToProviders(entries);
  check("providers have baseUrl", providers.every((p) => p.baseUrl.startsWith("https://")));
  check("provider ids", providers.map((p) => p.id).join(",").includes("deepseek"), providers.map((p) => p.id).join(","));
}
{
  const json = JSON.stringify([{ vendor: "openai", apiKey: "sk-abcdefghijklmnopqrstuvwxyz", baseUrl: "https://example.test/v1" }]);
  const entries = parseConfigText(json);
  check("json array parsed", entries.length === 1 && entries[0].vendor === "openai" && entries[0].baseUrl === "https://example.test/v1", JSON.stringify(entries));
  const ai = parseAiEntries('```json\n[{"vendor":"deepseek","name":"DeepSeek","baseUrl":"https://api.deepseek.com/v1","apiKey":"sk-xyz12345678901234567890"}]\n```');
  check("AI answer parsed", ai.length === 1 && ai[0].vendor === "deepseek");
  check("AI prompt lists vendors", buildAiImportPrompt().includes("deepseek"));
}
{
  const groups = normalizeGroups([
    { name: "coding", models: ["a", "b"], strategy: "best_of", enabled: true },
    { name: "bad name!", models: ["a"] },
    { name: "nomembers", models: [] },
    { name: "coding", models: ["c"], strategy: "random" }
  ]);
  check("groups normalized/deduped", groups.length === 1 && groups[0].strategy === "best_of", JSON.stringify(groups));
  check("group strategy fallback", normalizeGroup({ name: "x", models: ["m"], strategy: "nonsense" }).strategy === "random");
}

// ---------------------------------------------------------------- temp SQLite
console.log("== readDbConfig ==");
const dir = await mkdtemp(join(tmpdir(), "flapi-test-"));
const dbPath = join(dir, "freeapi.db");
{
  const db = new DatabaseSync(dbPath);
  db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  db.exec("CREATE TABLE api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT NOT NULL, label TEXT, encrypted_key TEXT, iv TEXT, auth_tag TEXT, status TEXT DEFAULT 'unknown', enabled INTEGER DEFAULT 1, created_at TEXT, last_checked_at TEXT)");
  db.exec("CREATE TABLE models (id INTEGER PRIMARY KEY AUTOINCREMENT, platform TEXT, model_id TEXT, display_name TEXT, enabled INTEGER DEFAULT 1, context_window INTEGER)");
  db.prepare("INSERT INTO settings (key,value) VALUES (?,?)").run("unified_api_key", "unified-test-key");
  db.prepare("INSERT INTO settings (key,value) VALUES (?,?)").run("custom_model_groups", JSON.stringify([{ name: "fl-group", description: "x", models: ["m1"], strategy: "random", enabled: true }]));
  db.prepare("INSERT INTO api_keys (platform, label, status, enabled) VALUES (?,?,?,?)").run("deepseek", "main", "ok", 1);
  db.prepare("INSERT INTO api_keys (platform, label, status, enabled) VALUES (?,?,?,?)").run("deepseek", "second", "invalid", 1);
  db.prepare("INSERT INTO api_keys (platform, label, status, enabled) VALUES (?,?,?,?)").run("groq", "g", "ok", 0);
  db.prepare("INSERT INTO models (platform, model_id, display_name, enabled, context_window) VALUES (?,?,?,?,?)").run("deepseek", "deepseek-chat", "DeepSeek Chat", 1, 128000);
  db.prepare("INSERT INTO models (platform, model_id, display_name, enabled, context_window) VALUES (?,?,?,?,?)").run("groq", "llama-x", "Llama X", 0, 8000);
  db.close();
  const cfg = await readDbConfig({ dbPath });
  check("db found", cfg.found === true && cfg.path === dbPath);
  check("unified key", cfg.unifiedApiKey === "unified-test-key", cfg.unifiedApiKey);
  const ds = cfg.providers.find((p) => p.platform === "deepseek");
  check("deepseek provider aggregate", ds && ds.keys === 2 && ds.enabledKeys === 2 && ds.statuses.ok === 1 && ds.statuses.invalid === 1, JSON.stringify(ds));
  check("model count per platform", ds && ds.models === 1, JSON.stringify(ds));
  check("db fallback models", cfg.models.length === 1 && cfg.models[0].id === "deepseek:deepseek-chat", JSON.stringify(cfg.models));
  check("freellmapi groups read", cfg.groups.length === 1 && cfg.groups[0].name === "fl-group");
}

// ---------------------------------------------------------------- mock upstream
console.log("== bridge / groups ==");
const requests = [];
function startMock(name, handler) {
  return new Promise((resolve) => {
    const server = createServer(async (req, res) => {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const text = Buffer.concat(chunks).toString("utf8");
      let body; try { body = JSON.parse(text || "{}"); } catch { body = {}; }
      if (req.method === "POST") requests.push({ server: name, url: req.url, auth: req.headers.authorization, ua: req.headers["user-agent"], body });
      handler(req, res, body, name);
    });
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}

const upstream = await startMock("up", async (req, res, body) => {
  if (req.method === "GET" && req.url === "/v1/models") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ object: "list", data: [
      { id: "auto", object: "model", name: "Auto", owned_by: "freellmapi" },
      { id: "mock-a", object: "model", name: "Mock A", owned_by: "freellmapi", context_window: 64000 },
      { id: "mock-b", object: "model", name: "Mock B", owned_by: "freellmapi" },
      { id: "mock-fail", object: "model", name: "Mock Fail", owned_by: "freellmapi" },
      { id: "auto:fast", object: "model", name: "Fast chain", owned_by: "freellmapi" }
    ] }));
    return;
  }
  if (req.method === "POST" && req.url === "/v1/chat/completions") {
    if (body.model === "mock-fail") {
      res.statusCode = 500; res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ error: { message: "mock exploded" } })); return;
    }
    if (body.model === "auto" && body.messages?.some((m) => String(m.content).includes("【回答 1"))) {
      // judge call
      const prompt = body.messages.map((m) => String(m.content)).join("\n");
      const wantsNumber = prompt.includes("只输出一个整数");
      const answer = wantsNumber ? "2" : "SYNTH-JUDGED";
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ id: "j1", object: "chat.completion", model: "auto", choices: [{ index: 0, message: { role: "assistant", content: answer }, finish_reason: "stop" }] }));
      return;
    }
    const answer = `ANS:${body.model}`;
    if (body.stream) {
      res.setHeader("content-type", "text/event-stream");
      res.write(`data: ${JSON.stringify({ id: "s1", object: "chat.completion.chunk", model: body.model, choices: [{ index: 0, delta: { role: "assistant", content: answer }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ id: "s1", object: "chat.completion.chunk", model: body.model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
      res.write("data: [DONE]\n\n"); res.end(); return;
    }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: "c1", object: "chat.completion", model: body.model, choices: [{ index: 0, message: { role: "assistant", content: answer }, finish_reason: "stop" }] }));
    return;
  }
  res.statusCode = 404; res.end("no");
});
const extraSrv = await startMock("extra", async (req, res, body) => {
  if (req.method === "GET" && req.url === "/v1/models") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ data: [{ id: "em1", object: "model", name: "Extra Model 1" }] }));
    return;
  }
  if (req.method === "POST" && req.url === "/v1/chat/completions") {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ id: "e1", object: "chat.completion", model: body.model, choices: [{ index: 0, message: { role: "assistant", content: `EXTRA:${body.model}` }, finish_reason: "stop" }] }));
    return;
  }
  res.statusCode = 404; res.end("no");
});

const baseUrl = `http://127.0.0.1:${upstream.port}`;
const extraBase = `http://127.0.0.1:${extraSrv.port}`;
check("v1Url normalizes", v1Url(baseUrl) === `${baseUrl}/v1` && v1Url(baseUrl + "/v1/") === `${baseUrl}/v1`);

const fetched = await fetchModels({ baseUrl, apiKey: "unified-test-key" });
check("fetchModels ok", fetched.ok && fetched.models.length === 5 && fetched.models.find((m) => m.id === "auto").kind === "auto" && fetched.models.find((m) => m.id === "auto:fast").kind === "chain", JSON.stringify(fetched).slice(0, 300));

const groups = [
  { name: "g-random", models: ["mock/mock-fail", "mock/mock-a", "mock/mock-b"], strategy: "random", enabled: true },
  { name: "g-synth", models: ["mock/mock-a", "mock/mock-b"], strategy: "synthesize", enabled: true },
  { name: "g-best", models: ["mock/mock-a", "mock/mock-b"], strategy: "best_of", enabled: true }
];
const extraProviders = [{ id: "extra1", name: "Extra One", baseUrl: extraBase, apiKey: "ek", enabled: true }];
const catalog = [
  ...fetched.models.map((m) => ({ wire: m.id, displayName: m.name, contextWindow: m.contextWindow, kind: m.kind })),
  { wire: "extra1/em1", displayName: "Extra One · Extra Model 1", kind: "extra" },
  ...groups.map((g) => ({ wire: g.name, displayName: g.name, kind: "group", strategy: g.strategy }))
];
const bridge = await startChatBridge({
  catalog: () => catalog, groups: () => groups,
  // Every model is served by a connected provider; there is no implicit gateway.
  extraProviders: () => [
    { id: "mock", name: "Mock", baseUrl, apiKey: "unified-test-key", enabled: true },
    ...extraProviders
  ],
  extraModels: (id) => (id === "mock" ? catalog.filter((e) => e.kind === "model").map((e) => ({ id: e.wire, name: e.displayName })) : []),
  judgeModel: () => "mock/auto", logger: { warn: console.log }
});

async function chat(model, extraBody = {}) {
  const r = await fetch(`${bridge.baseUrl}/chat/completions`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: "hi" }], ...extraBody })
  });
  const text = await r.text();
  return { status: r.status, text };
}

{
  const r = await fetch(`${bridge.baseUrl}/models`);
  const list = await r.json();
  check("bridge lists models", list.data.length === catalog.length && list.data.some((m) => m.id === "g-random"), JSON.stringify(list).slice(0, 200));
  const reqBefore = requests.filter((x) => x.url === "/v1/chat/completions").length;
  const p = await chat("mock/mock-a");
  const req = requests.filter((x) => x.url === "/v1/chat/completions").at(-1);
  check("passthrough non-stream", p.status === 200 && completionText(JSON.parse(p.text)) === "ANS:mock-a", p.text.slice(0, 200));
  check("upstream got auth header", req.auth === "Bearer unified-test-key", req.auth);
  check("upstream identifies the plugin client", /^dsh-connect-all\//.test(req.ua ?? ""), req.ua);
  const ps = await chat("mock/mock-a", { stream: true });
  check("passthrough stream", ps.status === 200 && ps.text.includes("ANS:mock-a") && ps.text.includes("[DONE]"), ps.text.slice(0, 200));
  const pe = await chat("extra1/em1");
  check("extra provider routed", pe.status === 200 && JSON.parse(pe.text).choices[0].message.content === "EXTRA:em1", pe.text.slice(0, 200));
  const exReq = requests.filter((x) => x.server === "extra" && x.url === "/v1/chat/completions").at(-1);
  check("extra got its key + stripped model", exReq.auth === "Bearer ek" && exReq.body.model === "em1", JSON.stringify(exReq));
  check("extra provider identifies the plugin client", /^dsh-connect-all\//.test(exReq.ua ?? ""), exReq.ua);
  const pf = await chat("mock/mock-fail");
  check("upstream error passthrough", pf.status === 500 && pf.text.includes("mock exploded"), pf.text.slice(0, 200));
}
{
  let allOk = true;
  for (let i = 0; i < 8; i++) {
    const r = await chat("g-random");
    if (r.status !== 200 || !r.text.includes("ANS:mock-")) { allOk = false; console.log("   random attempt failed:", r.status, r.text.slice(0, 120)); }
  }
  check("group random failover (8 runs)", allOk);
  const rs = await chat("g-random", { stream: true });
  check("group random stream", rs.status === 200 && rs.text.includes("ANS:mock-") && rs.text.includes("[DONE]"), rs.text.slice(0, 150));
}
{
  const r = await chat("g-synth");
  check("group synthesize (judge answer)", r.status === 200 && JSON.parse(r.text).choices[0].message.content === "SYNTH-JUDGED", r.text.slice(0, 300));
  const judgeReq = requests.filter((x) => x.url === "/v1/chat/completions" && x.body.model === "auto").at(-1);
  check("judge saw both answers", judgeReq && JSON.stringify(judgeReq.body.messages).includes("ANS:mock-a") && JSON.stringify(judgeReq.body.messages).includes("ANS:mock-b"));
  const rs = await chat("g-synth", { stream: true });
  check("group synthesize stream", rs.status === 200 && rs.text.includes("SYNTH-JUDGED") && rs.text.includes("[DONE]"), rs.text.slice(0, 200));
}
{
  const r = await chat("g-best");
  check("group best_of picks #2", r.status === 200 && JSON.parse(r.text).choices[0].message.content === "ANS:mock-b", r.text.slice(0, 300));
}
{
  // local group name must not shadow a real upstream model id
  const shadow = [...groups, { name: "mock-a", models: ["mock-b"], strategy: "random", enabled: true }];
  const bridge2 = await startChatBridge({
    catalog: () => [...catalog, { wire: "mock/mock-a", displayName: "Mock A", kind: "model" }],
    groups: () => shadow,
    extraProviders: () => [{ id: "mock", name: "Mock", baseUrl, apiKey: "unified-test-key", enabled: true }],
    extraModels: () => [{ id: "mock-a", name: "Mock A" }],
    logger: { warn: console.log }
  });
  const r = await fetch(`${bridge2.baseUrl}/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "mock/mock-a", messages: [{ role: "user", content: "hi" }] }) });
  const txt = await r.text();
  check("upstream model id wins over group name", txt.includes("ANS:mock-a"), txt.slice(0, 150));
  await bridge2.close();
}
{
  const r = await chat("g-best", { tools: [{ type: "function", function: { name: "f" } }] });
  const judgeReq = requests.filter((x) => x.url === "/v1/chat/completions" && x.body.model === "auto").at(-1);
  check("judge calls carry no tools", judgeReq && judgeReq.body.tools === undefined, JSON.stringify(judgeReq.body).slice(0, 200));
}
await bridge.close();
await new Promise((r) => upstream.server.close(r));
await new Promise((r) => extraSrv.server.close(r));

// ---------------------------------------------------------------- vendors
console.log("== vendors ==");
{
  const { VENDORS, vendorOf, canonicalId, vendorName, quotaVendors } = await import(lib + "vendors.js");
  check("vendor registry populated", VENDORS.length >= 20, String(VENDORS.length));
  check("vendorOf resolves alias", vendorOf("kimi")?.id === "moonshot", vendorOf("kimi")?.id);
  check("canonicalId maps alias", canonicalId("gemini") === "google", canonicalId("gemini"));
  check("vendorName resolves", vendorName("deepseek") === "DeepSeek", vendorName("deepseek"));
  check("vendorName falls back", vendorName("nope-vendor") === "nope-vendor");
  check("every vendor has baseUrl", VENDORS.every((v) => typeof v.baseUrl === "string" && v.baseUrl.length > 0));
  check("local vendors keyless", VENDORS.filter((v) => v.local === true).every((v) => v.keyless === true));
  check("quota vendors declared", quotaVendors().length >= 3, String(quotaVendors().length));
  check("no duplicate vendor ids", new Set(VENDORS.map((v) => v.id)).size === VENDORS.length);
  check("most vendors have an auth page", VENDORS.filter((v) => typeof v.authUrl === "string" && v.authUrl.startsWith("https://")).length >= 15, String(VENDORS.filter((v) => v.authUrl).length));
  check("auth pages are https", VENDORS.filter((v) => v.authUrl).every((v) => v.authUrl.startsWith("https://")));
}

// ---------------------------------------------------------------- discovery
console.log("== discovery ==");
{
  const { vendorFromKey, vendorFromName, discoverCredentials } = await import(lib + "discover.js");
  check("key shape → openrouter", vendorFromKey("sk-or-v1-" + "a".repeat(40)) === "openrouter");
  check("key shape → groq", vendorFromKey("gsk_" + "b".repeat(30)) === "groq");
  check("key shape → google", vendorFromKey("AIza" + "c".repeat(35)) === "google");
  check("unknown key shape", vendorFromKey("totally-unknown-format-key") === "");
  check("name → vendor", vendorFromName("DEEPSEEK_API_KEY") === "deepseek");
  check("alias name → vendor", vendorFromName("KIMI_API_KEY") === "moonshot");

  // A credential file anywhere under a scanned root is found by content.
  const root = join(dir, "scanroot");
  const deep = join(root, "some-client", "nested");
  await mkdir(deep, { recursive: true });
  await writeFile(join(deep, "auth.json"), JSON.stringify({
    deepseek: { type: "api", key: "sk-" + "d".repeat(32) },
    oauthish: { type: "oauth", access: "not-a-key-shape" }
  }));
  await writeFile(join(deep, "credentials.txt"), "GROQ_API_KEY=gsk_" + "e".repeat(30) + "\n");
  const found = await discoverCredentials({ roots: [root] });
  const ids = found.entries.map((e) => e.id);
  check("discovers vendor from JSON file", ids.includes("deepseek"), ids.join(","));
  check("discovers vendor from env-style file", ids.includes("groq"), ids.join(","));
  check("skips non-key material", !found.entries.some((e) => e.apiKey === "not-a-key-shape"));
  check("reports scanned count", found.scanned >= 1, String(found.scanned));
  check("saved providers included", (await discoverCredentials({ roots: [root], saved: [{ id: "openai", baseUrl: "https://api.openai.com/v1", apiKey: "sk-" + "f".repeat(40) }] })).entries.some((e) => e.id === "openai"));
}

// ---------------------------------------------------------------- web auth
console.log("== webauth ==");
{
  const { extractToken } = await import(lib + "webauth.js");
  check("token from bare string", extractToken("abc123token") === "abc123token");
  check("token from query", extractToken("http://127.0.0.1:1/cb?token=xyz") === "xyz");
  check("token from access_token", extractToken("http://127.0.0.1:1/cb?access_token=at1") === "at1");
  check("token from fragment", extractToken("http://127.0.0.1:1/cb#token=frag") === "frag");
  check("empty input", extractToken("") === "");
}

// ---------------------------------------------------------------- presets
console.log("== presets ==");
{
  const { PRESETS, presetOf, offeredPresets } = await import(lib + "presets.js");
  check("preset catalogue is large", PRESETS.length >= 90, String(PRESETS.length));
  check("every preset has id and name", PRESETS.every((p) => p.id && p.name));
  // Every preset that points at a vendor console must use https; `custom` is the
  // "any OpenAI-compatible endpoint" escape hatch and has no console page.
  check("preset urls are https when present", PRESETS.every((p) => p.url === "" || p.url.startsWith("https://")),
    JSON.stringify(PRESETS.filter((p) => p.url !== "" && !p.url.startsWith("https://")).map((p) => p.id)));
  check("no duplicate preset ids", new Set(PRESETS.map((p) => p.id)).size === PRESETS.length);
  check("presetOf resolves", presetOf("deepseek") === undefined || presetOf("deepseek").id === "deepseek");
  check("offeredPresets hides hidden", offeredPresets().every((p) => p.hidden !== true));
  check("offered subset of all", offeredPresets().length <= PRESETS.length, `${offeredPresets().length}/${PRESETS.length}`);
  check("keyless presets exist", PRESETS.some((p) => p.keyless === true));
  const keyless = PRESETS.find((p) => p.keyless === true);
  check("keyless preset has id", typeof keyless?.id === "string" && keyless.id.length > 0);
}

await rm(dir, { recursive: true, force: true });
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);

