# Connect All

One hub for every model vendor already signed in on this machine, inside DeepSeek Harness. It brings together the strongest pieces of three tools:

- **dsh-model**: subscription OAuth (bundled CLIProxyAPI engine), free pool, model groups, the check-in framework;
- **dsh-checkin-all**: multi-account check-in, manual credentials, DIY check-in services, streaks and cumulative credits;
- **FreeLLMAPI**: the preset vendor catalogue, AI bulk import, unified-key/gateway ideas.

It is not an adapter for any one client: desktop apps, CLIs, terminal tools, browser sessions and environment variables are all just sources of "a login that already exists here".

> Package: `@zjk01/dsh-connect-all` (previously `@zjk01/dsh-connect-freellmapi`).
> The DSH model provider id remains `freellmapi` so existing sessions and model selections keep working.

## Features

### 1. Providers (Providers tab)

- **Preset catalogue** (40+ sources aligned with dsh-model): search → Connect → authorise or paste a key in the dialog.
- **Local sign-in detection** (read-only, never returns secrets):
  - desktop clients: WorkBuddy / WorkBuddy AI, Trae, Qoder, Doubao / DoubaoWork, MiniMax Code, LobsterAI, ChatGLM, QuWork, OpenCode;
  - CLIs / terminal tools: OpenCode, Codex CLI, Claude Code CLI, Gemini CLI, Qwen Code CLI, Kimi CLI, GitHub CLI (`gh`);
  - engine OAuth credential files and environment variables.
  - Expired credentials count as signed out.
- **Batch detection**: tick any vendors → "Detect selected", or "Detect local sign-ins" for everything.
- **Connect dialog**:
  - engine OAuth (Codex, Claude, Kimi, Grok, Muse, Antigravity, Devin): auth link with Open auth page / Copy link / waiting, device code for device flows, callback URL input for callback flows;
  - API-key sources: key + base URL, with an "Open key page" button;
  - local-client sources: detected channels and sign-in state.
- **AI bulk import**: paste FreeLLMAPI JSON / `.env` / CSV / prose; preview then import once.

### 2. Overview

Vendor-centric: signed in / connected / checked in today, with streaks. Click any row or Details to jump to the Providers tab with that vendor's dialog open. Engine/bridge health and self-test live at the bottom.

### 3. Daily check-in (Check-in tab)

- **Built-in services**: MiniMax Code, WPS Lingxi, Baidu DuMate, AStudio, Huawei CodeArts, SenseTime Raccoon, China Telecom TeleAgent, OfficeAce (Huawei Cloud), Qoder, Trae, Doubao, WorkBuddy (CN) and DIY custom services. All days are Beijing time; Qoder's round opens at 10:00 Beijing.
- **Multiple accounts**: each account is checked in and reported separately; any success marks the service as done for the day. Local sign-ins and manual accounts participate together (deduplicated).
  - manual credentials for Lingxi, DuMate, AStudio, CodeArts, Raccoon, TeleAgent;
  - Qoder personal access tokens (CN / international);
  - Doubao Cookies (paste, or read from a local browser / Doubao app);
  - OfficeAce: browser sign-in (one account per login, refreshed and written back);
  - WorkBuddy: local vault sign-in + manual tokens (`secrets.json → checkin.manual.buddy`).
- **DIY check-in services**: copy the prompt for the AI, paste the returned JSON definition, then it joins check-in immediately; deletable.
- **Automatic**: on by default; a random 5–55 minute delay after start, then hourly retry for failures/missing items. Toggleable.
- **History**: last 400 days stored; streaks and cumulative credits per service; failures carry advice.
- Deliberately not included: Epic free games (unrelated to model providers), WorkBuddy international check-in (the product has none), per-service schedule times.

### 4. Models and routing

- One loopback bridge exposes every adopted vendor's models to DSH;
- **Engine**: bundled CLIProxyAPI 8.0.13 for subscription OAuth login and routing;
- **Free pool**: `free/auto`, `free/smart`, `free/fast` aggregate models with limit/cooldown failover;
- **Model groups**: `random`, `synthesize`, `best_of`;
- **Quota**: live balance for vendors that expose a quota endpoint.

### 5. Settings layout

Overview · Providers · Models · Free pool · Model groups · Engine · Check-in · Settings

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
- `mgmt.json` — engine management secret (loopback only)
- `engine/` — engine config and OAuth credential directory

## Tests

```bash
npm test
```

## License

MIT
