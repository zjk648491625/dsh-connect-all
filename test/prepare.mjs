// Prepare an isolated copy of the plugin plus dependency stubs, so tests can
// import lib/index.js without the DSH host and without polluting the plugin dir.
//
// Usage: const { dir, cleanup } = await prepare();
//        const mod = await import(`file:///${dir}/lib/index.js`);
import { cp, mkdir, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** The plugin root (this file lives in `<root>/test/`). */
const PLUGIN = dirname(dirname(fileURLToPath(import.meta.url)));

const LLM = `export class LlmAdapter {
  providerInfo(provider) { return { id: provider, name: provider }; }
  providerRetryPolicy() { return undefined; }
  imageRequestPricing() { return undefined; }
  imageRequestTarget() { return { width: 1024, height: 1024, maxImageBytes: 1, imageTargetBytes: 1 }; }
  async listModels() { return []; }
  async resolveModel(provider, model) { return { provider, id: model, name: model }; }
  async prepareCall(provider, model) { return { model: { provider, id: model }, stream: () => (async function* () {})() }; }
  async *stream() {}
}
export function resolveRetryPolicy() {
  return { mode: "normal", maxRetries: 2, retryableCodes: [], initialDelayMs: 100, maxDelayMs: 1000, jitterRatio: 0 };
}
`;

const LLM_PI_AI = `export class PiAiAdapter {
  constructor(options) { this.options = options; }
  providerInfo(provider) { return { id: provider, name: provider }; }
  providerRetryPolicy() { return undefined; }
  async listModels() { return []; }
  async resolveModel(provider, model) { return { provider, id: model, name: model }; }
  async prepareCall(provider, model) { return { model: { provider, id: model }, stream: () => (async function* () {})() }; }
  async *stream() {}
}
`;

const PI_AI = `export function createProvider(definition) { return { ...definition }; }\n`;
const PI_AI_OPENAI = `export function openAICompletionsApi() { return { kind: "openai-completions" }; }\n`;

async function pkg(root, name, files) {
  const dir = join(root, "node_modules", name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "package.json"), JSON.stringify({ name, type: "module", main: "index.js" }), "utf8");
  for (const [file, content] of Object.entries(files)) {
    const target = join(dir, file);
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, content, "utf8");
  }
}

export async function prepare() {
  const dir = await mkdtemp(join(tmpdir(), "flapi-copy-"));
  await cp(join(PLUGIN, "lib"), join(dir, "lib"), { recursive: true });
  await writeFile(join(dir, "package.json"), JSON.stringify({ name: "@zjk01/dsh-connect-freellmapi", type: "module", main: "lib/index.js" }), "utf8");
  await pkg(dir, "@deepseek-ai/dsh-llm", { "index.js": LLM });
  await pkg(dir, "@deepseek-ai/dsh-llm-pi-ai", { "index.js": LLM_PI_AI });
  await pkg(dir, "@earendil-works/pi-ai", {
    "index.js": PI_AI,
    "api/openai-completions.lazy.js": PI_AI_OPENAI,
    "package.json": JSON.stringify({
      name: "@earendil-works/pi-ai", type: "module", main: "index.js",
      exports: { ".": "./index.js", "./api/openai-completions.lazy": "./api/openai-completions.lazy.js" }
    })
  });
  // Real dependencies the ported modules need (yaml renders the engine config).
  const realYaml = join(PLUGIN, "node_modules", "yaml");
  try {
    await cp(realYaml, join(dir, "node_modules", "yaml"), { recursive: true });
  } catch {
    // yaml not installed in the source tree: tests that need it will say so.
  }
  return { dir, cleanup: () => rm(dir, { recursive: true, force: true }) };
}
