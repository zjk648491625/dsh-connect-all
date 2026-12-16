// Combo failover: a combo/<id> request tries members in order.
import { createServer } from "node:http";

const lib = "file:///C:/Users/zjk64/.dsh/profiles/desktop/vendor/dsh-connect-freellmapi/lib/";
const { startChatBridge } = await import(lib + "chat.js");

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name, detail ?? ""); }
};

// An upstream where "bad" always rate-limits and "good" answers.
const seen = [];
const upstream = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  let body = {};
  try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch {}
  if (req.method === "POST") seen.push(body.model);
  if (body.model === "bad") {
    res.statusCode = 429;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: { message: "rate limit exceeded" } }));
    return;
  }
  if (body.model === "hard") {
    res.statusCode = 400;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: { message: "invalid parameter: nonsense" } }));
    return;
  }
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({
    id: "c1", object: "chat.completion", model: body.model,
    choices: [{ index: 0, message: { role: "assistant", content: `OK:${body.model}` }, finish_reason: "stop" }]
  }));
});
await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
const upstreamBase = `http://127.0.0.1:${upstream.address().port}`;

const combos = [
  { id: "fallback", name: "Fallback", models: ["mock/bad", "mock/good"] },
  { id: "allbad", name: "AllBad", models: ["mock/bad"] },
  { id: "hardfirst", name: "HardFirst", models: ["mock/hard", "mock/good"] }
];
const catalog = [
  { wire: "bad", displayName: "Bad", kind: "model" },
  { wire: "good", displayName: "Good", kind: "model" },
  { wire: "hard", displayName: "Hard", kind: "model" },
  { wire: "combo/fallback", displayName: "Fallback", kind: "combo" },
  { wire: "combo/allbad", displayName: "AllBad", kind: "combo" },
  { wire: "combo/hardfirst", displayName: "HardFirst", kind: "combo" }
];

const bridge = await startChatBridge({
  catalog: () => catalog,
  groups: () => [],
  extraProviders: () => [{ id: "mock", name: "Mock", baseUrl: upstreamBase, apiKey: "k", enabled: true }],
  extraModels: () => [{ id: "bad", name: "Bad" }, { id: "good", name: "Good" }, { id: "hard", name: "Hard" }],


  comboList: () => combos,
  logger: { warn() {} }
});

const chat = async (model) => {
  const r = await fetch(`${bridge.baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, messages: [{ role: "user", content: "hi" }] })
  });
  return { status: r.status, text: await r.text() };
};

console.log("== combo failover ==");
{
  seen.length = 0;
  const r = await chat("combo/fallback");
  check("combo falls over to the next member", r.status === 200 && r.text.includes("OK:good"), r.text.slice(0, 200));
  check("first member was tried first", seen[0] === "bad", JSON.stringify(seen));
  check("both members tried", seen.includes("bad") && seen.includes("good"), JSON.stringify(seen));
}

console.log("== combo exhausted ==");
{
  const r = await chat("combo/allbad");
  check("all-failed combo reports the upstream status", r.status === 429, String(r.status));
  check("error body passed through", r.text.includes("rate limit"), r.text.slice(0, 160));
}

console.log("== hard error stops the chain ==");
{
  seen.length = 0;
  const r = await chat("combo/hardfirst");
  check("hard 400 is final", r.status === 400, String(r.status));
  check("did not try the next member", !seen.includes("good"), JSON.stringify(seen));
}

console.log("== unknown combo ==");
{
  const r = await chat("combo/nope");
  check("unknown combo is 404", r.status === 404, String(r.status));
}

await bridge.close();
await new Promise((r) => upstream.close(r));
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;

