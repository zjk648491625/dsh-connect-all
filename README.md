# DSH Connect FreeLLMAPI

A DeepSeek Harness plugin that connects [FreeLLMAPI](https://github.com/zjk648491625/freellmapi) to DSH: it reads FreeLLMAPI's configuration and model catalogue, exposes the gateway's models (including `auto`, `auto:<chain>` and `fusion`) as ordinary DSH models, and provides a compact settings page for **providers, models, finally exposed models and model groups**.

## Features

- **Reads FreeLLMAPI's config (read-only)**: opens FreeLLMAPI's SQLite database (`<home>/server/data/freeapi.db` or `FREEAPI_DB_PATH`) and reads
  - providers (`api_keys.platform`) with key counts / enabled counts / statuses (the encrypted key material is never read or decrypted);
  - the model catalogue (`models`) as a fallback when the server is down;
  - the unified API key (`settings.unified_api_key`) — filled in automatically;
  - FreeLLMAPI's own custom model groups (`custom_model_groups`) — shown read-only.
- **Models in DSH**: a loopback OpenAI-compatible bridge (`127.0.0.1`, random port) exposes FreeLLMAPI's `/v1` models as the `freellmapi` provider, with streaming and tool-call passthrough.
- **Model groups** (inspired by FreeLLMAPI's custom model groups, implemented in the plugin):
  - `random` — shuffle the members and serve the first successful answer; the rest are the failover order (streaming supported).
  - `synthesize` — ask every member, then a judge model merges the answers into one.
  - `best_of` — ask every member, then a judge model picks the best.
  - The group name is the request model id; an upstream model id wins on collision. `synthesize` / `best_of` are buffered and do not forward tool calls.
- **Provider list**: FreeLLMAPI providers, the plugin's own "extra providers" (direct OpenAI-compatible endpoints) and other installed `dsh-connect-*` plugins. One click opens the FreeLLMAPI dashboard.
- **One-click detect & import**: no hand-typing base URLs and keys. "Detect providers" reads what this machine already has — **environment variables** (`DEEPSEEK_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, … for 20+ vendors), **local clients' sign-ins** (OpenCode is one source among them, not a feature of its own; API-key entries are adopted, OAuth sessions skipped), **OpenAI-compatible services already running** (Ollama `:11434`, LM Studio `:1234`, no key needed) and providers already imported (flagged, never duplicated). Detection is offline and read-only; model lists are fetched on import.
- **AI config import**: paste a pile of keys + vendors (ENV / JSON / CSV / free text); rules parse it first, then a FreeLLMAPI model (default `auto`) fills in vendors, base URLs and ownership; confirm to save as extra providers. Common vendors are built in (DeepSeek, OpenRouter, SiliconFlow, Groq, Gemini, Zhipu, Moonshot, DashScope, Volcano Ark, MiniMax, xAI, Mistral, Together, Fireworks, NVIDIA, Perplexity, Cerebras, DeepInfra, Novita, SambaNova, Ollama, LM Studio, OpenCode Zen, …) and custom base URLs from the AI are accepted too.
- **OpenCode integration**: OpenCode participates in the detection import above like any other client (it is a provider source, not a separate feature); the plugin can also write FreeLLMAPI's URL + unified key into OpenCode's `opencode.json` + `auth.json` (same as FreeLLMAPI's `setup-opencode`) with `freellmapi/auto` as default.
- **Self-test / route check**: probes a model (or group) through DSH's own `llm.stream`.

## Settings page

Five tabs:

| Tab | Contents |
| --- | --- |
| Overview | connection state, endpoint, key/database readiness, four counters (upstream / extra / groups / exposed), refresh, open dashboard, self-test |
| Providers | FreeLLMAPI providers (keys, models), extra providers (toggle / delete / add), **one-click detect & import**, AI import |
| Models | sub-tabs "Upstream models" (search, tick = visible in DSH) and "Finally exposed" (what DSH actually offers) |
| Groups | create / edit / delete / enable, strategy, member multi-select, judge model and prompt |
| Settings | enable switch, FreeLLMAPI URL, unified API key, FreeLLMAPI home, database path, write OpenCode config, diagnostics |

## How it works

```
DSH ──▶ freellmapi provider (pi-ai openai-completions)
           │
           ▼
     loopback bridge 127.0.0.1 (/v1/models, /v1/chat/completions)
       ├─ ordinary model id ────────▶ FreeLLMAPI /v1/chat/completions (streaming passthrough)
       ├─ vendor/model ──────────────▶ extra provider (direct OpenAI-compatible endpoint)
       └─ group name ───────────────▶ random / synthesize / best_of
```

- Plugin state: `~/.dsh/state/dsh-connect-freellmapi/settings.json` (URL, unified key, groups, extra providers; atomic writes).
- The FreeLLMAPI database is opened **read-only**; encrypted provider keys are never read.
- The settings page and the status route always mask keys; no plaintext key is returned.

## Install

```bash
npx dsh plugin --profile desktop add @zjk01/dsh-connect-freellmapi
```

From local source:

```bash
npx dsh plugin --profile desktop add "file:<your dir>/dsh-connect-freellmapi"
```

## Requirements

1. [FreeLLMAPI](https://github.com/zjk648491625/freellmapi) at `http://127.0.0.1:3001` by default (the URL is configurable; extra providers and local groups work without it, but AI import and the `auto` judge need it online).
2. Node.js `^24.22.3 || >=26.13.1`, DSH `>=0.2.1-rc.2 <0.4.0-0`.

## Environment

- `FREEAPI_DB_PATH` — FreeLLMAPI database path (takes precedence over the configured home).
- `FREELLMAPI_HOME` — FreeLLMAPI checkout/install root (default `~/IdeaProjects/freellmapi`).
- `XDG_CONFIG_HOME` / `XDG_DATA_HOME` — OpenCode config / data directories.

## Notes and limits

- `synthesize` and `best_of` need a judge model: FreeLLMAPI's `auto` by default, configurable in the Groups tab (any model id, including `vendor/model`). If every member fails the request returns 502.
- Group strategies make one **non-streaming** call per member and then answer with a buffered SSE stream; tool calls only pass through for ordinary models and `random` groups.
- Extra provider models have ids like `vendor/model` (e.g. `deepseek/deepseek-chat`). Their list comes from the provider's `/models`, falling back to the manually entered list or the AI-imported list.
- Imported keys live in the plugin's own `settings.json` (plain JSON under the DSH state dir). The detection and preview endpoints only ever return masks; plaintext keys stay on the Host. OAuth sessions (e.g. `github-copilot`) are not imported.

## Development

The repository ships a host-free test suite (no DSH process needed; dependency stubs are created in a temp dir so the plugin directory stays clean):

```bash
npm test          # 153 assertions: bridge/parsers, provider detection, client render, Host routes
npm run mock      # a mock FreeLLMAPI gateway on 127.0.0.1:3001 for end-to-end checks
```

- `test/core.test.mjs` — rule/AI config parsing, SQLite config reading, the loopback bridge, all three group strategies, OpenCode config writing.
- `test/detect.test.mjs` — one-click detection: environment variables, local client credentials, loopback service probing, masking and de-duplication.
- `test/client.test.mjs` — loads `lib/client.js` through a stubbed module loader + React and asserts the locale keys, slot registrations and rendered panel.
- `test/host.test.mjs` — mounts `lib/index.js` on a fake Cordis context and drives the real `status` / `action` HTTP handlers.

## License

MIT


