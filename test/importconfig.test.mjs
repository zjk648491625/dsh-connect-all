// Bulk import parser: every input shape a user might paste.
const lib = "file:///C:/Users/zjk64/.dsh/profiles/desktop/vendor/dsh-connect-freellmapi/lib/";
const { parseImport, vendorFromKey, vendorFromText, looksLikeKey, mergeModelEntries, buildImportPrompt } = await import(lib + "importconfig.js");

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name, detail ?? ""); }
};

const DEEPSEEK = "sk-" + "a".repeat(32);
const GROQ = "gsk_" + "b".repeat(30);
const OPENROUTER = "sk-or-v1-" + "c".repeat(40);
const GOOGLE = "AIza" + "d".repeat(35);

console.log("== vendor detection ==");
{
  check("key shape openrouter", vendorFromKey(OPENROUTER) === "openrouter");
  check("key shape groq", vendorFromKey(GROQ) === "groq");
  check("key shape google", vendorFromKey(GOOGLE) === "google");
  check("key shape deepseek", vendorFromKey(DEEPSEEK) === "deepseek");
  check("unknown key", vendorFromKey("totally-unknown-key-value") === "");
  check("name deepseek", vendorFromText("DEEPSEEK_API_KEY") === "deepseek");
  check("chinese name", vendorFromText("智谱 key") === "zhipu");
  check("alias kimi", vendorFromText("KIMI_API_KEY") === "moonshot");
  check("looksLikeKey rejects prose", looksLikeKey("hello world this is not a key") === false);
  check("looksLikeKey accepts", looksLikeKey(OPENROUTER) === true);
}

console.log("== FreeLLMAPI JSON export ==");
{
  const text = JSON.stringify([
    { platform: "deepseek", label: "main", key: DEEPSEEK },
    { platform: "groq", label: "g", key: GROQ }
  ]);
  const r = parseImport(text);
  check("json detected", r.method === "json", r.method);
  check("two vendors", r.entries.length === 2, JSON.stringify(r.entries.map((e) => e.vendor)));
  check("names resolved", r.entries.some((e) => e.name === "DeepSeek"), JSON.stringify(r.entries.map((e) => e.name)));
  check("keys preserved", r.entries.some((e) => e.apiKey === DEEPSEEK));
}

console.log("== nested / gateway shapes ==");
{
  const nested = JSON.stringify({ keys: [{ vendor: "openrouter", credentials: { apiKey: OPENROUTER } }] });
  const a = parseImport(nested);
  check("nested credentials read", a.entries.length === 1 && a.entries[0].vendor === "openrouter", JSON.stringify(a.entries));

  const map = JSON.stringify({ deepseek: DEEPSEEK, groq: GROQ });
  const b = parseImport(map);
  check("vendor→key map read", b.entries.length === 2, JSON.stringify(b.entries.map((e) => e.vendor)));

  const withBase = JSON.stringify([{ id: "my-gateway", apiKey: "custom-key-" + "e".repeat(20), baseUrl: "http://127.0.0.1:9999/v1" }]);
  const c = parseImport(withBase);
  check("custom base url kept", c.entries.some((e) => e.baseUrl === "http://127.0.0.1:9999/v1"), JSON.stringify(c.entries));
}

console.log("== .env ==");
{
  const text = `# my keys\nexport DEEPSEEK_API_KEY=${DEEPSEEK}\nGROQ_API_KEY=${GROQ}\n`;
  const r = parseImport(text);
  check("env detected", r.method === "lines", r.method);
  check("env vendors", r.entries.length === 2, JSON.stringify(r.entries.map((e) => e.vendor)));
  check("env base urls filled", r.entries.every((e) => e.baseUrl.startsWith("https://")), JSON.stringify(r.entries.map((e) => e.baseUrl)));
}

console.log("== CSV ==");
{
  const text = `platform,key,baseUrl\nopenrouter,${OPENROUTER},\n`;
  const r = parseImport(text);
  check("csv detected", r.method === "csv", r.method);
  check("csv vendor", r.entries.length === 1 && r.entries[0].vendor === "openrouter", JSON.stringify(r.entries));
}

console.log("== prose ==");
{
  const text = `我的 deepseek key 是 ${DEEPSEEK}\n还有 groq 的：${GROQ}`;
  const r = parseImport(text);
  check("prose parsed", r.entries.length === 2, JSON.stringify(r.entries.map((e) => e.vendor)));
}

console.log("== dedupe ==");
{
  const text = `DEEPSEEK_API_KEY=${DEEPSEEK}\nDEEPSEEK_API_KEY=${DEEPSEEK}`;
  const r = parseImport(text);
  check("same key once", r.entries.length === 1, JSON.stringify(r.entries));
}

console.log("== empty / garbage ==");
{
  check("empty input", parseImport("").entries.length === 0);
  check("garbage input", parseImport("just some words here").entries.length === 0);
  check("method none", parseImport("nothing useful").method === "none");
}

console.log("== model fallback ==");
{
  const answer = "```json\n[{\"vendor\":\"zhipu\",\"baseUrl\":\"https://open.bigmodel.cn/api/paas/v4\",\"apiKey\":\"zhipu-test-ffffffffffffffffffffffffffffff\"}]\n```";
  const merged = mergeModelEntries([], answer);
  check("model entries parsed", merged.length === 1 && merged[0].vendor === "zhipu", JSON.stringify(merged));
  check("prompt lists vendors", buildImportPrompt().includes("deepseek"));
}

console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;

