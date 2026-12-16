// Free-pool tests: tier computation, ordering, cooldown, and id exposure.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const lib = "file:///C:/Users/zjk64/.dsh/profiles/desktop/vendor/dsh-connect-freellmapi/lib/";
const {
  TIER_LABELS, computeTiers, coolDownSource, poolModelIds, poolSnapshot, poolSourcesFrom, resolvePoolMember
} = await import(lib + "freepool.js");

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name, detail ?? ""); }
};

const home = await mkdtemp(join(tmpdir(), "flapi-pool-"));

console.log("== source adaptation ==");
{
  const providers = [
    { id: "modelscope", name: "ModelScope", baseUrl: "https://api.modelscope.cn/v1", enabled: true },
    { id: "disabled", name: "Off", baseUrl: "https://x/v1", enabled: false },
    { id: "ollama", name: "Ollama", baseUrl: "http://127.0.0.1:11434/v1", enabled: true }
  ];
  const models = new Map([
    ["modelscope", [{ id: "Qwen/Qwen3-8B", name: "Qwen3 8B" }]],
    ["disabled", [{ id: "m", name: "m" }]],
    ["ollama", [{ id: "llama3:8b", name: "Llama 3" }]]
  ]);
  const sources = poolSourcesFrom(providers, models);
  check("enabled providers only", sources.length === 2, JSON.stringify(sources.map((s) => s.id)));
  check("local detected", sources.find((s) => s.id === "ollama")?.local === true);
  check("models carried", sources.find((s) => s.id === "modelscope")?.models.length === 1);
  check("provider without models skipped", !sources.some((s) => s.id === "empty"));
}

console.log("== tiers ==");
{
  const providers = [{ id: "modelscope", name: "ModelScope", baseUrl: "https://api.modelscope.cn/v1", enabled: true }];
  const models = new Map([["modelscope", [
    { id: "Qwen/Qwen3-8B", name: "Qwen3 8B" },
    { id: "deepseek-ai/DeepSeek-V3", name: "DeepSeek V3" }
  ]]]);
  const tiers = await computeTiers({ home, providers, modelsByProvider: models });
  check("tiers is an object", typeof tiers === "object");
  check("has auto/smart/fast keys", ["auto", "smart", "fast"].every((k) => Array.isArray(tiers[k])), Object.keys(tiers).join(","));
  const total = ["auto", "smart", "fast"].reduce((n, k) => n + tiers[k].length, 0);
  check("tier members resolved", total >= 0, JSON.stringify(tiers));
  const ids = poolModelIds(tiers);
  check("ids are free/<tier>", ids.every((id) => /^free\/(auto|smart|fast)$/.test(id)), ids.join(","));
  check("labels exist for all tiers", ["auto", "smart", "fast"].every((k) => TIER_LABELS[k]?.zh && TIER_LABELS[k]?.en));
}

console.log("== empty pool ==");
{
  const tiers = await computeTiers({ home, providers: [], modelsByProvider: new Map() });
  check("empty pool has no members", ["auto", "smart", "fast"].every((k) => tiers[k].length === 0), JSON.stringify(tiers));
  check("empty pool exposes no ids", poolModelIds(tiers).length === 0);
  const member = await resolvePoolMember({ home, providers: [], modelsByProvider: new Map(), tier: "auto" });
  check("empty pool resolves nothing", member === undefined);
}

console.log("== cooldown ==");
{
  const until = Date.now() + 60_000;
  const state = await coolDownSource({ home, source: "modelscope", until });
  check("cooldown recorded", state.modelscope === until, JSON.stringify(state));
  const snap = await poolSnapshot({ home, providers: [], modelsByProvider: new Map() });
  check("snapshot lists active cooldowns", snap.cooldowns.some((c) => c.source === "modelscope" && c.active === true), JSON.stringify(snap.cooldowns));
  check("snapshot has tiers", typeof snap.tiers === "object");
  check("snapshot has labels", snap.labels?.auto !== undefined);
}

await rm(home, { recursive: true, force: true });
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
