# Provider Hub for DeepSeek Harness

One hub that brings **every model vendor already signed in on this machine** into DeepSeek Harness, modelled on [FreeLLMAPI](https://github.com/zjk648491625/freellmapi): no hand-typing base URLs and keys — discover what exists, sign in through the browser where a vendor only issues web tokens, then route across all of them with one model.

> It is not an adapter for any one client. Local CLIs, desktop apps and browser helpers are all just sources of "a credential that already exists here"; nothing in the plugin is written for a specific product.

## Features

### 1. Preset provider catalogue
The Providers tab is the full preset list (104 vendors, mirroring FreeLLMAPI's platform table): search → "Connect" → paste one key (keyless vendors save directly) → the model list is pulled automatically. Every entry links straight to that vendor's key page.

### 2. Import from this machine
"Import from this machine" reads — read-only — the vendor credentials this machine already signed in to, and adopts them so their free / granted-credit models are usable right away:

- **environment variables** — the common `<VENDOR>_API_KEY` names;
- **credential files left by any local client, CLI or browser helper** — the vendor is identified from the **shape of the secret** (`sk-or-v1-…` → OpenRouter, `gsk_…` → Groq, `AIza…` → Gemini, …), not from which product wrote the file;
- **OpenAI-compatible services already running** — Ollama, LM Studio (no key needed).

Discovery is offline and read-only; model lists are fetched on import.

### 3. Browser sign-in
Some vendors only issue tokens from a web page. Settings → "Browser sign-in": pick a vendor, start the flow, the plugin opens the sign-in page and listens on a loopback callback; press "Finish" once the browser is done. Pasting a token or callback URL works too.

### 4. Quota and free allowance
For vendors that declare a quota endpoint (DeepSeek, OpenRouter, SiliconFlow, Moonshot, …) the remaining balance is read live and shown. Vendors without one show nothing — no invented numbers.

### 5. Daily check-in
One click checks in everywhere it is supported, with optional **check-in on Host start** and an **hourly repeat interval**.

### 6. Unified model routing
Every adopted vendor's models are exposed to DSH through one loopback bridge (`freellmapi` provider):

- ordinary model ids pass through (streaming and tool calls included);
- `vendor/model` ids go straight to that vendor;
- **model groups**: `random` (shuffle + failover), `synthesize` (merge answers), `best_of` (pick the best);
- FreeLLMAPI's own configuration is read too (read-only SQLite: providers, catalogue, unified key, its custom groups).

### 7. Config import
- **AI import** — paste a pile of keys and a vendor list (ENV / JSON / CSV / free text); rules parse it first, then a FreeLLMAPI model fills in vendors and base URLs; confirm to import. Plaintext keys never leave the Host — the page only ever holds masks and a one-shot token.
- **Manual add** — any OpenAI-compatible endpoint.

## Settings page

| Tab | Contents |
| --- | --- |
| Overview | connection state, endpoint, four counters, refresh, open the FreeLLMAPI dashboard, per-model self-test |
| Providers | adopted providers (toggle / delete / quota / check-in), **preset catalogue (104 vendors, search + connect)**, import from this machine, FreeLLMAPI upstream providers |
| Models | sub-tabs "Upstream models" (search, tick = visible in DSH) and "Finally exposed" |
| Groups | create / edit / delete / enable, strategy, members, judge model and prompt |
| Settings | enable switch, FreeLLMAPI URL and key, home / database path, **check-in & quota**, **browser sign-in**, diagnostics |

## How it works

```
DSH ──▶ freellmapi provider (pi-ai openai-completions)
           │
           ▼
     loopback bridge 127.0.0.1 (/v1/models, /v1/chat/completions)
       ├─ ordinary model id ──▶ FreeLLMAPI /v1/chat/completions (streaming passthrough)
       ├─ vendor/model ───────▶ that vendor directly (OpenAI-compatible)
       └─ group name ─────────▶ random / synthesize / best_of
```

- Plugin state: `~/.dsh/state/dsh-connect-freellmapi/settings.json` (atomic writes).
- The FreeLLMAPI database is opened **read-only**; encrypted provider keys are never read.
- Every key is masked in the settings page and the status route.

## Install

```bash
npx dsh plugin --profile desktop add @zjk01/dsh-connect-freellmapi
```

From local source:

```bash
npx dsh plugin --profile desktop add "file:<your dir>/dsh-connect-freellmapi"
```

## Requirements

1. [FreeLLMAPI](https://github.com/zjk648491625/freellmapi) at `http://127.0.0.1:3001` by default (configurable; direct vendors and model groups work without it, AI import and the `auto` judge need it online).
2. Node.js `^24.22.3 || >=26.13.1`, DSH `>=0.2.1-rc.2 <0.4.0-0`.

## Environment

- `FREEAPI_DB_PATH` — FreeLLMAPI database path.
- `FREELLMAPI_HOME` — FreeLLMAPI checkout/install root (default `~/IdeaProjects/freellmapi`).
- `<VENDOR>_API_KEY` — picked up directly by one-click discovery.

## Notes and limits

- Quota and check-in exist only for vendors that actually document such an endpoint; others are shown as unavailable rather than faked.
- `synthesize` / `best_of` need a judge model: FreeLLMAPI's `auto` by default, configurable in the Groups tab. If every member fails the request returns 502.
- Group strategies make one **non-streaming** call per member and answer with a buffered SSE stream; tool calls only pass through for ordinary models and `random` groups.
- Imported keys live in the plugin's own `settings.json` (plain JSON under the DSH state dir). Discovery and preview endpoints only return masks.

## Development

```bash
npm test    # no interaction, no DSH process; dependency stubs are built in a temp dir
```

- `test/core.test.mjs` — config parsing, SQLite reading, the loopback bridge, all three group strategies, the vendor registry, universal credential discovery, web-auth token extraction.
- `test/client.test.mjs` — loads `lib/client.js` through a stubbed module loader + React and asserts locale keys, slot registrations and the rendered panel.
- `test/host.test.mjs` — mounts `lib/index.js` on a fake Cordis context and drives the real `status` / `action` HTTP handlers.

## License

MIT

