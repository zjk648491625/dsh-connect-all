// Unit tests for one-click provider detection (lib/detect.js).
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name, detail ?? ""); }
};

const libDir = join(dirname(dirname(fileURLToPath(import.meta.url))), "lib");
const { detectProviders, maskDetected, VENDOR_ENV } = await import(`${pathToFileURL(libDir).href}/detect.js`);

// Isolate the home so a real ~/.local/share/opencode never leaks into the test.
const home = await mkdtemp(join(tmpdir(), "flapi-detect-"));
process.env.XDG_DATA_HOME = join(home, "data");
process.env.XDG_CONFIG_HOME = join(home, "config");
const savedEnv = { ...process.env };
const clearVendorEnv = () => {
  for (const names of Object.values(VENDOR_ENV)) for (const name of names) delete process.env[name];
};

console.log("== env detection ==");
clearVendorEnv();
{
  const none = await detectProviders({ timeoutMs: 50 });
  check("no env → no env entries", !none.entries.some((e) => e.source === "env"), JSON.stringify(none.entries.map((e) => e.id)));

  process.env.DEEPSEEK_API_KEY = "sk-deepseek-abcdefghijklmnop";
  process.env.GROQ_API_KEY = "gsk_abcdefghijklmnopqrstuvwxyz";
  const some = await detectProviders({ timeoutMs: 50 });
  const ids = some.entries.map((e) => e.id);
  check("env deepseek detected", ids.includes("deepseek"), ids.join(","));
  check("env groq detected", ids.includes("groq"));
  check("env entry keeps key on host", some.entries.find((e) => e.id === "deepseek")?.apiKey === "sk-deepseek-abcdefghijklmnop");
  check("env entry labelled", some.entries.find((e) => e.id === "deepseek")?.sourceLabel.includes("DEEPSEEK_API_KEY"), some.entries.find((e) => e.id === "deepseek")?.sourceLabel);
  check("env counts reported", some.sources.find((s) => s.id === "env")?.count === 2, JSON.stringify(some.sources));

  // An alias variable must not double-report the same vendor.
  process.env.GEMINI_API_KEY = "AIzaSyABCDEFGHIJKLMNOPQRSTUV";
  process.env.GOOGLE_API_KEY = "AIzaSyABCDEFGHIJKLMNOPQRSTUV";
  const aliased = await detectProviders({ timeoutMs: 50 });
  check("aliases collapse to one vendor", aliased.entries.filter((e) => e.id === "google").length === 1, JSON.stringify(aliased.entries.map((e) => e.id)));
  delete process.env.GEMINI_API_KEY;
  delete process.env.GOOGLE_API_KEY;

  // Too-short values are not credentials.
  process.env.MISTRAL_API_KEY = "short";
  const short = await detectProviders({ timeoutMs: 50 });
  check("short env value ignored", !short.entries.some((e) => e.id === "mistral"));
  delete process.env.MISTRAL_API_KEY;

  const masked = some.entries.map(maskDetected);
  check("maskDetected hides keys", masked.every((m) => !("apiKey" in m)), JSON.stringify(Object.keys(masked[0] ?? {})));
  check("maskDetected gives hints", masked.filter((m) => m.hasKey).every((m) => m.keyHint.includes("…")), JSON.stringify(masked.map((m) => m.keyHint)));
}

console.log("== local client credentials ==");
clearVendorEnv();
{
  const dataDir = join(home, "data", "opencode");
  await mkdir(dataDir, { recursive: true });
  await writeFile(join(dataDir, "auth.json"), JSON.stringify({
    deepseek: { type: "api", key: "sk-from-client-abcdefghijklmnop" },
    "github-copilot": { type: "oauth", refresh: "r", access: "a", expires: 0 },
    unknownvendor: { type: "api", key: "zzz-unknown-abcdefghijklmnop" },
    openai: { type: "api", key: "sk-openai-abcdefghijklmnopqrst" }
  }), "utf8");

  const result = await detectProviders({ timeoutMs: 50 });
  const byId = new Map(result.entries.map((e) => [e.id, e]));
  check("client key adopted", byId.get("deepseek")?.source === "opencode", JSON.stringify(byId.get("deepseek")));
  check("client key value used", byId.get("deepseek")?.apiKey === "sk-from-client-abcdefghijklmnop");
  check("oauth entries skipped", !byId.has("github-copilot"));
  check("unknown vendor skipped", !byId.has("unknownvendor"));
  check("second client vendor adopted", byId.get("openai")?.source === "opencode");
  check("client source counted", result.sources.find((s) => s.id === "opencode")?.count === 2, JSON.stringify(result.sources));

  // A saved provider must not be re-offered as new.
  const withSaved = await detectProviders({ saved: [{ id: "deepseek", name: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", apiKey: "k" }], timeoutMs: 50 });
  check("saved provider marked", withSaved.entries.find((e) => e.id === "deepseek")?.source === "opencode", "env/client wins over saved");
}

console.log("== local services ==");
clearVendorEnv();
{
  const result = await detectProviders({ timeoutMs: 40 });
  check("dead local ports add nothing", !result.entries.some((e) => e.source === "local"), JSON.stringify(result.entries.map((e) => e.id)));

  // Point the probe at an ephemeral OpenAI-compatible service.
  const server = createServer((req, res) => {
    if (req.url?.endsWith("/models")) {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ data: [{ id: "llama3:8b" }, { id: "qwen2.5:7b" }] }));
      return;
    }
    res.statusCode = 404; res.end("no");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const live = await detectProviders({
    timeoutMs: 1_500,
    localServices: [{ id: "lmstudio", baseUrl: `http://127.0.0.1:${port}/v1` }]
  });
  const entry = live.entries.find((e) => e.source === "local");
  check("running service detected", entry !== undefined, JSON.stringify(live.entries.map((e) => [e.id, e.source])));
  check("service needs no key", entry !== undefined && entry.apiKey === "", JSON.stringify(entry));
  check("service models listed", entry?.models?.length === 2 && entry.models.includes("llama3:8b"), JSON.stringify(entry?.models));
  check("service source counted", live.sources.find((s) => s.id === "local")?.count === 1, JSON.stringify(live.sources));
  check("service masked as keyless", maskDetected(entry).hasKey === false);
  await new Promise((r) => server.close(r));
}

console.log("== saved providers ==");
clearVendorEnv();
{
  const result = await detectProviders({
    saved: [{ id: "my-gateway", name: "My Gateway", baseUrl: "http://127.0.0.1:9999/v1", apiKey: "k-1234567890", models: ["m1"] }],
    timeoutMs: 40
  });
  const entry = result.entries.find((e) => e.id === "my-gateway");
  check("saved provider listed", entry !== undefined, JSON.stringify(result.entries.map((e) => e.id)));
  check("saved provider flagged", entry?.alreadySaved === true);
  check("saved provider masked", maskDetected(entry).hasKey === true && maskDetected(entry).keyHint.includes("…"));
}

process.env = savedEnv;
await rm(home, { recursive: true, force: true });
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
