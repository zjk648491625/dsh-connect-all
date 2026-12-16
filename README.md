# Connect All

One hub for every model vendor already signed in on this machine, inside DeepSeek Harness. It brings together the strongest pieces of three tools:

- **dsh-model**: subscription OAuth (bundled CLIProxyAPI engine), free pool, model groups, the check-in framework;
- **dsh-checkin-all**: multi-account check-in, manual credentials, DIY check-in services, streaks and cumulative credits;
- **FreeLLMAPI**: the preset vendor catalogue, AI bulk import, unified-key/gateway ideas.

It is not an adapter for any one client: desktop apps, CLIs, terminal tools, browser sessions and environment variables are all just sources of "a login that already exists here".

> Package: `@zjk01/dsh-connect-all` (previously `@zjk01/dsh-connect-freellmapi`).
> Repository: `dsh-connect-all` (previously `dsh-connect-freellmapi`; old GitHub URLs redirect to the new name).
> The DSH model provider id remains `freellmapi` so existing sessions and model selections keep working.

## Features

### 1. Providers (Providers tab)

- **One unified list**: the "Signed-in / connected vendors (N)" card at the top merges connected model vendors with locally signed-in desktop clients / CLIs / terminal tools, with badges for connected, signed in, checked in today, streak and quota. Details opens the connect dialog; connected rows can be toggled or deleted.
- **Preset catalogue** (40+ sources aligned with dsh-model): search → Connect → authorise or paste a key in the dialog.
- **Local sign-in detection** (read-only, never returns secrets):
  - desktop clients: WorkBuddy / WorkBuddy AI, Trae, Qoder, Doubao / DoubaoWork, MiniMax Code, LobsterAI, ChatGLM, QuWork, OpenCode;
  - CLIs / terminal tools: OpenCode, Codex CLI, Claude Code CLI, Gemini CLI, Qwen Code CLI, Kimi CLI, GitHub CLI (`gh`);
  - engine OAuth credential files and environment variables.
  - Expired credentials count as signed out.
- **One detection button**: "Detect this computer" refreshes local sign-in detection and scans importable credentials in one go; results only show vendors not connected yet (already-connected ones are hidden), each with an Import button.
- **One-click web sign-in**: launches the sign-in page for every web-authorisation vendor (Codex, Claude, Kimi, Grok, Muse, Antigravity, Devin) and polls for completion; already signed-in or connected vendors are skipped. Device flows show the code, callback flows accept a pasted callback URL, and everything can be cancelled.
- **Connect dialog**:
  - engine OAuth: auth link with Open auth page / Copy link / waiting, device code for device flows, callback URL input for callback flows;
  - API-key sources: key + base URL, with an "Open key page" button;
  - local-client sources: detected channels and sign-in state.
- **AI bulk import**: paste FreeLLMAPI JSON / `.env` / CSV / prose; preview then import once.

### 2. Overview (simple summary)

One summary box: connected vendors, checked-in vendors (count + comma-separated names preview), total models, free models, and available tokens (estimated as the sum of context windows of visible models). The four stat boxes (signed in / connected / checked in today / models) and runtime state (engine, bridge, self-test) stay below. Vendor details and detection live on the Providers tab.

### 3. Daily check-in (Check-in tab)

- **Built-in services**: MiniMax Code, WPS Lingxi, Baidu DuMate, AStudio, Huawei CodeArts, SenseTime Raccoon, China Telecom TeleAgent, OfficeAce (Huawei Cloud), Qoder, Trae, Doubao, WorkBuddy (CN), LobsterAI, Zhipu Qingyan (ChatGLM), QuWork and DIY custom services. All days are Beijing time; Qoder's round opens at 10:00 Beijing.
- **All services at a glance**: the top of the Check-in tab lists every supported service (built-in + custom) with today's state, whether this computer is signed in, how many accounts are configured and a usage hint. Services that are not signed in or configured are listed too, with instructions to add them in the cards below.
- **Multiple accounts**: each account is checked in and reported separately; any success marks the service as done for the day. Local sign-ins and manual accounts participate together (deduplicated).
  - manual credentials for Lingxi, DuMate, AStudio, CodeArts, Raccoon, TeleAgent;
  - Qoder personal access tokens (CN / international);
  - Doubao Cookies (paste, or read from a local browser / Doubao app);
  - OfficeAce: browser sign-in (one account per login, refreshed and written back);
  - WorkBuddy: local vault sign-in + manual tokens (`secrets.json → checkin.manual.buddy`).
- **Local client auto check-in**: LobsterAI, Zhipu Qingyan and QuWork read the signed-in local client (SQLite / Cookies) and check in automatically; refreshed tokens are cached only in the plugin state directory (never written back to the client), and the cache invalidates itself when the client signs in again.
- **DIY check-in services**: copy the prompt for the AI, paste the returned JSON definition, then it joins check-in immediately; deletable.
- **Automatic**: on by default; a random 5–55 minute delay after start, then hourly retry for failures/missing items. Toggleable.
- **History**: last 400 days stored; streaks and cumulative credits per service; failures carry advice.
- Deliberately not included: Epic free games (unrelated to model providers), WorkBuddy international check-in (the product has none), per-service schedule times.

### 4. Models and routing

- One loopback bridge exposes every adopted vendor's models to DSH;
- **Engine**: bundled CLIProxyAPI 8.0.13 for subscription OAuth login and routing;
- **Free pool**: `free/auto`, `free/smart`, `free/fast` aggregate models with limit/cooldown failover;
- **Model groups**: `random`, `synthesize`, `best_of`; "AI-generate group" opens a preset config page (purpose, optional name, strategy, max members), then picks from the configured available models and ticks them in the edit form for you to confirm and save;
- **Quota**: live balance for vendors that expose a quota endpoint.
- **Model metrics and filters (Models tab)**:
  - **Metrics**: speed and intelligence come from FreeLLMAPI's public catalogue (`https://api.freellmapi.co/v1/latest`, fetched daily and cached) — `sizeLabel` / `intelligenceRank` / `speedRank` are converted to 0–100 percentiles and matched by platform + model id first, then model id or model tail. Score = stability 50% + speed 25% + intelligence 25% (stability is the bridge success rate over the last 7 days; 50 until calls are recorded). Activity = bridge calls in the last 7 days. Free = free-catalogue proof, exact FreeLLMAPI match, a `free` model-id tag or a WorkBuddy free flag. Credit multiplier appears when a source provides it (0 when free, averaged across sources). Models without metadata simply show no speed/intelligence but keep activity and free information.
  - **Filters and sorting**: free (all / free only / non-free only), minimum speed / intelligence / score / activity, maximum multiplier; sort by speed, intelligence, score, activity, multiplier or name; Top 10 / Top 20.
  - **Quick picks**: Speed / Intelligence / Score / Activity Top 10 and Top 20, auto best (score Top 10), fastest (speed ≥ threshold, 80 when left empty), smartest (intelligence ≥ threshold, 80 when left empty), reset filters.
  - **Bulk actions**: "Tick all free" and "Untick all paid" are available on both the Upstream models and Exposed sub-tabs; unticking paid hides every model not proven free, while model groups and the free pool are left alone.
- **Thinking effort**:
  - Every model row on the Models tab has a "Thinking" dropdown; the model-group editor has the same field plus two extra choices: "Follow members" advertises only levels every member supports (none when any member has no thinking config) and "Not offered" explicitly hides Effort for that group. Levels: Not offered / Off / Low / Medium / High / Minimal / XHigh / Max; base = Off/Low/Medium/High, extended adds Minimal/XHigh/Max.
  - A chosen level becomes the Effort row in DSH's model picker and the default: when DSH names no effort, the configured default is sent; Off (or no default) sends no `reasoning_effort` at all; "Not offered" hides the Effort row.
  - The loopback bridge forwards `reasoning_effort` upstream; group members are clamped to their own configured levels (an unconfigured member gets the request as-is, an explicitly disabled member has the parameter removed), and the judge/synthesizer uses its own configured default.
  - Two extra bulk buttons on the Models tab: "Enable thinking for all (base)" (sets every non-group model to Off/Low/Medium/High with default Off) and "Disable thinking for all" (clears every model's thinking config; explicit group configs stay).
  - Whether an upstream accepts a given `reasoning_effort` level is up to that upstream — choose another level or "Not offered" if it is rejected. Engine (subscription) models use the same pass-through.

### 5. Tab layout

Overview · Providers · Models · Free pool · Model groups · Check-in · Settings

- The old Engine tab is gone (engine state lives in the overview runtime box).
- The Settings "one-click browser sign-in" card is gone; use "One-click web sign-in" on the Providers tab.
- The Settings toggle "Enable the Connect All model provider in DSH (serve models to DSH)" controls whether the plugin's aggregated models appear in DSH's picker; saving it on starts the local bridge and engine if they are not running (a failure is reported).

## Install

```bash
dsh plugin --profile desktop add @zjk01/dsh-connect-all
```

For a local checkout install: the old state directory (`state/dsh-connect-freellmapi`) is copied once to `state/dsh-connect-all` on first load, keeping settings, check-in history and engine registration.

## Data location

`~/.dsh/state/dsh-connect-all/` (override with `DSH_CONNECT_ALL_HOME`):

- `settings.json` — plugin settings
- `secrets.json` — manual credentials and Qoder / Doubao / OfficeAce / WorkBuddy accounts (0600)
- `checkin.json` — today's results plus 400 days of history
- `checkin-custom.json` — DIY check-in definitions
- `modelmeta.json` — cached FreeLLMAPI public model catalogue (refreshed daily)
- `model-stats.json` — 14 days of model call statistics (activity / success rate / average latency)
- `lobsterai-token.json`, `chatglm-token.json` — refreshed LobsterAI / ChatGLM tokens (never written back to the clients)
- `mgmt.json` — engine management secret (loopback only)
- `engine/` — engine config and OAuth credential directory

## Tests

```bash
npm test
```

## License

MIT
