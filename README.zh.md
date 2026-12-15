# DSH Connect FreeLLMAPI

把 [FreeLLMAPI](https://github.com/zjk648491625/freellmapi) 聚合网关接入 DeepSeek Harness 的插件：读取 FreeLLMAPI 的配置与模型目录，把它的模型（含 `auto` / `auto:<链>` / `fusion`）作为常规 DSH 模型提供；同时提供**厂商列表、模型列表、最终提供的模型、模型组**的整洁设置页。

## 功能

- **兼容读取 FreeLLMAPI 配置**：以只读方式打开 FreeLLMAPI 的 SQLite 数据库（默认 `<FreeLLMAPI 目录>/server/data/freeapi.db`，或 `FREEAPI_DB_PATH`），读取
  - 厂商（`api_keys.platform`）与密钥数量 / 启用数 / 状态（不读取、不解密密钥本体）；
  - 模型目录（`models`，服务器未启动时的回退列表）；
  - 统一 API key（`settings.unified_api_key`，自动填写，无需复制）；
  - FreeLLMAPI 自己的模型组（`custom_model_groups`，仅展示）。
- **模型接入 DSH**：本机回环 OpenAI 兼容桥（`127.0.0.1` 随机端口）把 FreeLLMAPI 的 `/v1` 模型作为 `freellmapi` provider 暴露给 DSH，支持流式输出与工具调用透传。
- **模型组**（参考 FreeLLMAPI 的模型组设计，三种策略都在插件侧实现）：
  - `random`：随机打乱成员顺序，第一个成功的回答；其余成员是故障转移顺序（流式同样可用）。
  - `synthesize`：让所有成员分别回答，再由评审模型整合成一个最终回答。
  - `best_of`：让所有成员分别回答，再由评审模型选出最好的一份。
  - 组名就是请求时的模型 id；与上游模型 id 重名时以上游为准。`synthesize` / `best_of` 为缓冲式回答，不转发工具调用。
- **厂商列表**：FreeLLMAPI 已配置的厂商；插件自己的「其他厂商（直连）」；本机已接入的其他 `dsh-connect-*` 插件。可一键打开 FreeLLMAPI 仪表盘。
- **一键检测导入厂商**：不用手填一堆地址和 key。点一次「检测可导入厂商」，插件会只读地查找本机已有的凭据——
  - **环境变量**（`DEEPSEEK_API_KEY`、`GROQ_API_KEY`、`OPENROUTER_API_KEY` 等 20+ 家厂商）；
  - **本地客户端的登录信息**（OpenCode 只是其中一个来源，不是单独功能；它 `auth.json` 里的 API 类厂商会被一并识别，OAuth 会话跳过）；
  - **本机已在运行的 OpenAI 兼容服务**（Ollama `:11434`、LM Studio `:1234`，无需密钥）；
  - 已在插件里导入过的厂商（标记为「已导入」，不会重复导入）。

  检测本身不联网、不调用厂商接口，所以很快；勾选后一次性导入，模型列表在导入时再拉。
- **AI 导入配置**：粘贴一堆 key 和厂商列表（ENV / JSON / CSV / 随手写的文本），先用规则解析一遍，再让 FreeLLMAPI 的模型（默认 `auto`）补全厂商、Base URL 与归属；预览确认后导入。支持 DeepSeek、OpenRouter、SiliconFlow、Groq、Gemini、智谱、Moonshot、DashScope、火山方舟、MiniMax、xAI、Mistral、Together、Fireworks、NVIDIA、Perplexity、Cerebras、DeepInfra、Novita、SambaNova、Ollama、LM Studio、OpenCode Zen 等常见 OpenAI 兼容厂商（也接受 AI 推断出的自定义 Base URL）。
- **OpenCode 联动**：OpenCode 与其他客户端一样，只作为**厂商来源**参与上面的检测导入；另外可把 FreeLLMAPI 的地址与统一 key 写入 OpenCode 的 `opencode.json` + `auth.json`（与 FreeLLMAPI 的 `setup-opencode` 一致），默认模型 `freellmapi/auto`。
- **自检 / 路由检查**：直接用 DSH 的 `llm.stream` 测试某个模型（含模型组）。

## 设置页

五个标签，一屏内紧凑展示：

| 标签 | 内容 |
| --- | --- |
| 概览 | 连接状态、接口地址、统一 key / 数据库是否就绪、四个计数（上游模型 / 其他厂商模型 / 模型组 / 最终提供）、刷新模型、打开仪表盘、选择模型自检 |
| 厂商 | FreeLLMAPI 厂商（密钥数、模型数）、其他厂商（启用 / 删除 / 手动添加）、**一键检测导入**、AI 导入 |
| 模型 | 子标签「上游模型」（搜索、勾选 = 在 DSH 中可见）与「最终提供」（DSH 里实际出现的模型列表） |
| 模型组 | 新建 / 编辑 / 删除 / 启用，策略选择，成员多选，评审模型与提示词 |
| 设置 | 启用开关、FreeLLMAPI 地址、统一 API key、FreeLLMAPI 目录、数据库路径、写入 OpenCode 配置、诊断 |

## 工作原理

```
DSH ──▶ freellmapi provider（pi-ai openai-completions）
           │
           ▼
     本机回环桥 127.0.0.1（/v1/models、/v1/chat/completions）
       ├─ 普通模型 id ──────────────▶ FreeLLMAPI /v1/chat/completions（流式透传）
       ├─ vendor/model ─────────────▶ 其他厂商（直连 OpenAI 兼容接口）
       └─ 模型组名 ─────────────────▶ random / synthesize / best_of
```

- 插件状态目录：`~/.dsh/state/dsh-connect-freellmapi/settings.json`（本插件自己的设置：地址、统一 key、模型组、其他厂商等；原子写入）。
- 对 FreeLLMAPI 数据库**只读**，不修改它的任何配置；`api_keys` 的加密内容不会被读取。
- 设置页与 `/plugins/dsh-connect-freellmapi/status` 中，所有 key 一律掩码显示，不返回明文。
- FreeLLMAPI 未启动时仍会展示数据库里的模型（回退列表），但对话需要网关在线。

## 安装

```bash
npx dsh plugin --profile desktop add @zjk01/dsh-connect-freellmapi
```

本地源码安装：

```bash
npx dsh plugin --profile desktop add "file:<你的目录>/dsh-connect-freellmapi"
```

## 要求

1. [FreeLLMAPI](https://github.com/zjk648491625/freellmapi)（默认 `http://127.0.0.1:3001`，可在设置里改地址；其他厂商直连与模型组可脱离 FreeLLMAPI 工作，但 AI 导入与 `auto` 评审依赖它在线）。
2. Node.js `^24.22.3 || >=26.13.1`，DSH `>=0.2.1-rc.2 <0.4.0-0`。

## 常用配置

- `FREEAPI_DB_PATH`：FreeLLMAPI 数据库路径（优先级高于设置里的目录）。
- `FREELLMAPI_HOME`：FreeLLMAPI 源码 / 安装目录（默认 `~/IdeaProjects/freellmapi`）。
- `XDG_CONFIG_HOME` / `XDG_DATA_HOME`：OpenCode 的配置 / 数据目录（默认 `~/.config/opencode`、`~/.local/share/opencode`）。

## 说明与限制

- `synthesize` 与 `best_of` 需要评审模型：默认用 FreeLLMAPI 的 `auto`，可在「模型组」里改成任意模型 id（包括 `vendor/model`）。成员全部失败时请求返回 502。
- 组策略会对每个成员各发一次**非流式**请求，再以普通（缓冲后的）SSE 流返回；工具调用只在普通模型与 `random` 组中透传。
- 其他厂商的模型 id 形如 `vendor/model`（例如 `deepseek/deepseek-chat`），在 DSH 模型选择器中直接可选；模型列表来自该厂商的 `/models`，失败时回退到手动填写的模型或 AI 导入的列表。
- 导入的 key 会写入本插件自己的 `settings.json`（明文 JSON，位于用户目录的 DSH 状态目录下）。检测与预览接口只返回掩码，明文始终留在 Host 侧；OAuth 会话（如 `github-copilot`）不会被导入。

## 开发与测试

仓库自带一套**不需要 DSH 进程**的测试（依赖桩建在临时目录里，不会污染插件目录）：

```bash
npm test          # 153 项断言：桥接/解析、一键检测、客户端渲染、Host 路由
npm run mock      # 在 127.0.0.1:3001 起一个模拟 FreeLLMAPI 网关，便于端到端验证
```

- `test/core.test.mjs`：规则/AI 配置解析、SQLite 配置读取、回环桥、三种模型组策略、OpenCode 配置写入。
- `test/detect.test.mjs`：一键检测——环境变量、本地客户端凭据、本机服务探测、掩码与去重。
- `test/client.test.mjs`：用桩模块加载器 + 桩 React 加载 `lib/client.js`，断言 locale 键、slot 注册与面板渲染。
- `test/host.test.mjs`：把 `lib/index.js` 挂到假 Cordis 上下文，驱动真实的 `status` / `action` HTTP 处理器。

## 许可

MIT



