// A mock FreeLLMAPI gateway on 127.0.0.1:3001, enough for an end-to-end check:
// GET /v1/models (catalog incl. auto / auto:<chain> / fusion), POST /v1/chat/completions.
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_PORT ?? 3001);
const KEY = process.env.MOCK_KEY ?? "fla-mock-unified-key";
const models = [
  { id: "auto", object: "model", owned_by: "freellmapi", name: "Auto (router picks the best available model)", context_window: 128000, available: true },
  { id: "fusion", object: "model", owned_by: "freellmapi", name: "Fusion", context_window: 128000, available: true },
  { id: "auto:fast", object: "model", owned_by: "freellmapi", name: "Fast chain", context_window: 64000, available: true },
  { id: "deepseek:deepseek-chat", object: "model", owned_by: "freellmapi", name: "DeepSeek Chat", context_window: 128000, available: true },
  { id: "groq:llama-3.3-70b", object: "model", owned_by: "freellmapi", name: "Llama 3.3 70B", context_window: 131072, available: true },
  { id: "siliconflow:Qwen3-8B", object: "model", owned_by: "freellmapi", name: "Qwen3 8B", context_window: 32768, available: false, unavailable_reason: "no_key" },
  { id: "mock-coding", object: "model", owned_by: "freellmapi", name: "Mock Coding Group", context_window: 128000, available: true }
];

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

const server = createServer(async (req, res) => {
  const auth = req.headers.authorization ?? "";
  const url = req.url ?? "/";
  if (req.method === "GET" && url.startsWith("/v1/models")) {
    return json(res, 200, { object: "list", data: models });
  }
  if (req.method === "POST" && url.startsWith("/v1/chat/completions")) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let body = {};
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}"); } catch {}
    if (auth !== `Bearer ${KEY}`) {
      return json(res, 401, { error: { message: "Invalid API key", type: "auth_error" } });
    }
    const answer = `MOCK-OK model=${body.model}`;
    if (body.stream) {
      res.setHeader("content-type", "text/event-stream; charset=utf-8");
      res.write(`data: ${JSON.stringify({ id: "chatcmpl-mock", object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta: { role: "assistant", content: answer }, finish_reason: null }] })}\n\n`);
      res.write(`data: ${JSON.stringify({ id: "chatcmpl-mock", object: "chat.completion.chunk", created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
      return;
    }
    return json(res, 200, { id: "chatcmpl-mock", object: "chat.completion", created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, message: { role: "assistant", content: answer }, finish_reason: "stop" }], usage: { prompt_tokens: 5, completion_tokens: 5, total_tokens: 10 } });
  }
  if (req.method === "GET" && url === "/") return json(res, 200, { ok: true, service: "mock-freellmapi" });
  json(res, 404, { error: { message: "not found" } });
});

server.listen(PORT, "127.0.0.1", () => console.log(`mock FreeLLMAPI on http://127.0.0.1:${PORT} key=${KEY}`));
