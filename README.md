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

- **Top action bar**: the operation hint sits at the very top of the tab, followed by a card with "Add provider", "Detect this computer", "One-click web sign-in" and "Refresh quota".
- **One unified list**: the "Signed-in / connected vendors (N)" card merges connected model vendors with locally signed-in desktop clients / CLIs / terminal tools, with badges for connected, signed in, checked in today, streak and quota. Details opens the connect dialog; connected rows can be toggled or deleted.
- **Add-provider dialog** (40+ sources aligned with dsh-model): "Add provider" opens a searchable picker (avatar, search box, connected / signed-in badges); picking a vendor opens the connect dialog to authorise or paste a key. The preset list is no longer rendered inline.
- **Local sign-in detection** (read-only, never returns secrets):
  - desktop clients: WorkBuddy / WorkBuddy AI, Trae, Qoder, Doubao / DoubaoWork, MiniMax Code, LobsterAI, ChatGLM, QuWork, OpenCode;
  - CLIs / terminal tools: OpenCode, Codex CLI, Claude Code CLI, Gemini CLI, Qwen Code CLI, Kimi CLI, GitHub CLI (`gh`);
  - engine OAuth credential files and environment variables.
  - Expired credentials count as signed out.
- **One detection button**: "Detect this computer" refreshes local sign-in detection and scans importable credentials in one go; results only show vendors not connected yet (already-connected ones are hidden), each with an Import button.
- **One-click web sign-in**: if any eligible vendor uses subscription OAuth, a risk notice and explicit confirmation appear before launch; otherwise it launches the sign-in page for every web-authorisation vendor (Codex, Claude, Kimi, Grok, Muse, Antigravity, Devin) and polls for completion. Already signed-in or connected vendors are skipped. Device flows show the code, callback flows accept a pasted callback URL, and everything can be cancelled.
- **Connect dialog**:
  - engine OAuth: a subscription-account risk notice, then an auth link with Open auth page / Copy link / waiting, device code for device flows and callback URL input for callback flows;
  - API-key sources: key + base URL, with an "Open key page" button;
  - local-client sources: detected channels and sign-in state.
- **AI bulk import**: paste FreeLLMAPI JSON / `.env` / CSV / prose; preview then import once.

### 2. Overview (simple summary)

One summary box: connected vendors, checked-in vendors (count + comma-separated names preview), total models, free models, and available tokens (estimated as the sum of context windows of visible models). The four stat boxes (signed in / connected / checked in today / models) and runtime state (engine, bridge, self-test) stay below. Vendor details and detection live on the Providers tab.

### 3. Daily check-in (Check-in tab)

- **Built-in services**: MiniMax Code, WPS Lingxi, Baidu DuMate, AStudio, Huawei CodeArts, SenseTime Raccoon, China Telecom TeleAgent, OfficeAce (Huawei Cloud), Qoder, Trae, Doubao, WorkBuddy (CN), LobsterAI, Zhipu Qingyan (ChatGLM), QuWork and DIY custom services. All days are Beijing time; Qoder's round opens at 10:00 Beijing.
- **Signed-in check-in accounts**: the Check-in tab keeps only two cards, "Signed-in check-in services" and "DIY check-in services". The list shows only check-in-capable accounts that are signed in or configured (browser, client and terminal sign-ins detected on this computer, and manual check-in credentials); it shares the same local sign-in state with the Providers tab, so vendors such as Trae, Qoder, Doubao and WorkBuddy detected there appear on both pages (connecting a model API key alone is not a check-in sign-in). Each row shows today's state, sign-in channels, account count, a usage hint, today's results, streak, cumulative credits and failure advice. The auto check-in toggle, "Check in everywhere", "Detect local sign-in", "Refresh results" and "Add check-in" live at the top of that card.
- **One-click local detection**: "Detect local sign-in" re-reads the current vendors' browser, desktop client and CLI / terminal sign-ins and rebuilds the available check-in checkers, refreshing the list; the Check-in and Providers tabs share the same detection state.
- **Add-check-in dialog**: "Add check-in" opens the same searchable vendor-picker shell as "Add provider", limited to check-in-capable vendors (including DIY custom services). Picking a vendor opens its configuration dialog to detect the local sign-in or enter credentials (manual credentials, Qoder PAT, Doubao Cookie + local read, OfficeAce browser sign-in); one service can have multiple accounts.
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
- **Engine**: bundled CLIProxyAPI 8.0.13 for subscription OAuth login and routing; starting a subscription authorisation now tries to start the engine on demand, and reports the concrete failure instead of pointing at the removed Engine tab;
- **Free pool**: `free/auto`, `free/smart`, `free/fast` aggregate models with limit/cooldown failover;
- **Model groups**: `random`, `synthesize`, `best_of`; "AI-generate group" opens a preset config page (purpose, optional name, strategy, max members), then picks from the configured available models and ticks them in the edit form for you to confirm and save;
- **Quota**: live balance for vendors that expose a quota endpoint.
- **Model metrics and filters (Models tab)**:
  - **Single-card layout**: both the Upstream models and Exposed sub-tabs use one card — title (with a ❓ help icon), auto-best and bulk action buttons, search / refresh, filters and the metric slider on top, the model list below. Explanatory text is collapsed into circled ❓ icons that open a popover on click, and the Models tab no longer shows the FreeLLMAPI name.
  - **Metrics**: speed and intelligence come from FreeLLMAPI's public catalogue (`https://api.freellmapi.co/v1/latest`, fetched daily and cached) — `sizeLabel` / `intelligenceRank` / `speedRank` are converted to 0–100 percentiles and matched by platform + model id first, then model id or model tail. Score = stability 50% + speed 25% + intelligence 25% (stability is the bridge success rate over the last 7 days; 50 until calls are recorded). Activity = bridge calls in the last 7 days. Free = free-catalogue proof, exact FreeLLMAPI match, a `free` model-id tag or a WorkBuddy free flag. Credit multiplier appears when a source provides it (0 when free, averaged across sources). Models without metadata simply show no speed/intelligence but keep activity and free information.
  - **Filters and sorting**: free (all / free only / non-free only) and sort order (speed, intelligence, score, activity, multiplier, name). The metric selector offers "No filter / Speed / Intelligence / Score / Activity / Multiplier / Speed Top / Intelligence Top / Score Top / Activity Top / Fastest / Smartest" followed by a draggable slider with the current value above it: Speed / Intelligence / Score / Activity use a 0–100 dual-thumb range, Multiplier a 0–10 dual-thumb range, and Top modes a 1–100 single slider for Top N; "Reset filters" sits next to it.
  - **Top action row**: Auto best (score Top 10), Tick all free, Untick all paid, Enable thinking for all (base) and Disable thinking for all; the last two explanations live behind ❓ popovers.
  - **Bulk actions**: "Tick all free" and "Untick all paid" are available on both the Upstream models and Exposed sub-tabs; unticking paid hides every model not proven free, while model groups and the free pool are left alone.
- **Thinking effort**:
  - Every model row on the Models tab has a "Thinking" dropdown; the model-group editor has the same field plus two extra choices: "Follow members" advertises only levels every member supports (none when any member has no thinking config) and "Not offered" explicitly hides Effort for that group. Levels: Not offered / Off / Low / Medium / High / Minimal / XHigh / Max; base = Off/Low/Medium/High, extended adds Minimal/XHigh/Max.
  - A chosen level becomes the Effort row in DSH's model picker and the default: when DSH names no effort, the configured default is sent; Off (or no default) sends no `reasoning_effort` at all; "Not offered" hides the Effort row.
  - The loopback bridge forwards `reasoning_effort` upstream; group members are clamped to their own configured levels (an unconfigured member gets the request as-is, an explicitly disabled member has the parameter removed), and the judge/synthesizer uses its own configured default.
  - Two extra bulk buttons on the Models tab: "Enable thinking for all (base)" (sets every non-group model to Off/Low/Medium/High with default Off) and "Disable thinking for all" (clears every model's thinking config; explicit group configs stay).
  - Whether an upstream accepts a given `reasoning_effort` level is up to that upstream — choose another level or "Not offered" if it is rejected. Engine (subscription) models use the same pass-through.
- **Request identity and account risk**:
  - Subscription/OAuth model requests go through the bundled CLIProxyAPI engine, which presents provider-specific official CLI request identities and headers where supported (for example Claude Code `claude-cli/...`, the Codex originator, Grok client headers and Kimi device headers). For model requests, the plugin itself does not add a second spoofing layer on top. Quota lookups use the known client identities where the endpoint expects them (Codex `codex_cli_rs`, Claude `claude-cli/...`) and only read balances.
  - The WorkBuddy integration resolves the installed desktop client's version for chat/probe requests and uses the CLI identity for token refresh and the catalogue. API-key vendors are called through their official API: the plugin sends an honest `User-Agent: dsh-connect-all/<version>` and OpenRouter attribution headers, and deliberately does not impersonate an official client. Faking an official client on an API-key endpoint does not prevent bans and may itself violate the terms.
  - **Ban risk cannot be removed.** Using subscription OAuth credentials through any third-party relay may violate the provider's terms and lead to rate limits, account restrictions or bans. Client-like headers only reduce an obvious fingerprint mismatch; they do not change IP/network/TLS fingerprints, request cadence and concurrency, usage patterns or account behaviour. Prefer official API keys or official clients, avoid using a primary account, keep usage normal, and do not share or rotate accounts to evade limits. Automated check-in carries its own risk.
  - The plugin does not run background model probes against subscription models; the Models tab "Test model" action is user-triggered. Quota lookups only read existing balances and do not refresh credentials.

### 5. Tab layout

Overview · Providers · Models · Free pool · Model groups · Check-in · Settings

- The old Engine tab is gone (engine state lives in the overview runtime box).
- The Settings "one-click browser sign-in" card is gone; use "One-click web sign-in" on the Providers tab.
- The Settings "Check-in & quota" card is gone; check-in, accounts and DIY services live on the Check-in tab.
- The action banner ("Working…") sits at the top of the page, replacing the old subtitle, so its position does not move with the window height. The page fits the settings panel; only the active tab's content scrolls, and list pages scroll with that content, so the outer settings panel does not grow a window scrollbar.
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
