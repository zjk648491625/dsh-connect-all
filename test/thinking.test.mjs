// Thinking-effort configuration: normalization, adapter exposure, request
// injection and bridge forwarding/clamping. Network is local only.
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getSupportedThinkingLevels } from "@earendil-works/pi-ai";

import { createFreellmapiAdapter, toPiModel } from "../lib/adapter.js";
import { startChatBridge } from "../lib/chat.js";
import { normalizeGroup, normalizeGroups, SettingsStore } from "../lib/settings.js";
import {
	clampThinkingLevel, groupThinking, hasThinkingLevels, normalizeThinkingConfig,
	normalizeThinkingMap, reasoningEffortFor, thinkingDefault, thinkingLevelMap, THINKING_LEVELS
} from "../lib/thinking.js";

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
	if (cond) { passed++; console.log("  PASS", name); }
	else { failed++; console.log("  FAIL", name, detail ?? ""); }
};

// ------------------------------------------------------------- normalization
{
	check("invalid values are not configs", normalizeThinkingConfig(null) === null && normalizeThinkingConfig("high") === null && normalizeThinkingConfig({}) === null && normalizeThinkingConfig({ levels: "high" }) === null);
	check("empty levels mean explicitly off", JSON.stringify(normalizeThinkingConfig({ levels: [] })) === JSON.stringify({ levels: [] }));
	check("off-only is canonicalized to no thinking", JSON.stringify(normalizeThinkingConfig({ levels: ["off"] })) === JSON.stringify({ levels: [] }));
	const normalized = normalizeThinkingConfig({ levels: ["HIGH", " low", "bogus", "low"], default: "LOW" });
	check("levels are ordered, deduped and unknown ones dropped", JSON.stringify(normalized) === JSON.stringify({ levels: ["low", "high"], default: "low" }), JSON.stringify(normalized));
	check("an invalid default is dropped", JSON.stringify(normalizeThinkingConfig({ levels: ["low", "high"], default: "medium" })) === JSON.stringify({ levels: ["low", "high"] }));
	check("a list of only unknown levels is malformed", normalizeThinkingConfig({ levels: ["ultra"] }) === null);
	check("hasThinkingLevels ignores off-only lists", hasThinkingLevels({ levels: ["off"] }) === false && hasThinkingLevels({ levels: ["off", "low"] }) === true);
	const map = normalizeThinkingMap({ "p/m": { levels: ["high", "low"], default: "high" }, bad: { levels: "x" }, "": { levels: ["low"] } });
	check("wire map normalization drops bad entries", Object.keys(map).length === 1 && map["p/m"].default === "high", JSON.stringify(map));
	check("non-object maps normalize to empty", JSON.stringify(normalizeThinkingMap(null)) === "{}" && JSON.stringify(normalizeThinkingMap([])) === "{}");
}
{
	// pi-ai's thinkingLevelMap semantics: null hides a level, undefined keeps it,
	// xhigh/max must be mapped explicitly; off is unmapped so no effort is sent.
	const base = thinkingLevelMap({ levels: ["off", "low", "medium", "high"] });
	check("base level map masks minimal/xhigh/max", base.minimal === null && base.off === undefined && base.low === "low" && base.medium === "medium" && base.high === "high" && base.xhigh === null && base.max === null, JSON.stringify(base));
	const noOff = thinkingLevelMap({ levels: ["low", "high"] });
	check("map without off masks off", noOff.off === null && noOff.low === "low" && noOff.medium === null, JSON.stringify(noOff));
	check("no config means no level map", thinkingLevelMap({ levels: [] }) === undefined && thinkingLevelMap(undefined) === undefined);
	check("default effort is only an active offered level", thinkingDefault({ levels: ["off", "low"], default: "low" }) === "low" && thinkingDefault({ levels: ["off", "low"], default: "off" }) === undefined && thinkingDefault({ levels: ["low"], default: "medium" }) === undefined);
	check("clamp keeps offered levels", clampThinkingLevel({ levels: ["off", "low", "high"] }, "low") === "low" && clampThinkingLevel({ levels: ["off", "low", "high"] }, "high") === "high");
	check("clamp moves unsupported levels to the next offered one", clampThinkingLevel({ levels: ["off", "low", "high"] }, "medium") === "high" && clampThinkingLevel({ levels: ["off", "low", "high"] }, "max") === "high");
	check("clamp falls back to a lower level when nothing higher exists", clampThinkingLevel({ levels: ["off", "low"] }, "xhigh") === "low");
	check("clamp turns off into omission upstream", reasoningEffortFor({ levels: ["off", "low"] }, "off") === undefined && clampThinkingLevel({ levels: ["off", "low"] }, "off") === "off");
	check("unconfigured members pass the request through", clampThinkingLevel(null, "xhigh") === "xhigh" && clampThinkingLevel(undefined, "high") === "high");
	check("unknown spellings pass through", clampThinkingLevel({ levels: ["off", "low"] }, "ultra") === "ultra");
	check("THINKING_LEVELS order", JSON.stringify(THINKING_LEVELS) === JSON.stringify(["off", "minimal", "low", "medium", "high", "xhigh", "max"]));
}

// ------------------------------------------------------------- group inheritance
{
	const map = {
		a: { levels: ["off", "low", "medium", "high"], default: "high" },
		b: { levels: ["off", "low", "high"] },
		c: { levels: ["off", "low"] }
	};
	const inherited = groupThinking({ name: "g", models: ["a", "b"] }, map);
	check("group inherits the levels all members share", JSON.stringify(inherited) === JSON.stringify({ levels: ["off", "low", "high"] }), JSON.stringify(inherited));
	check("group default stays off when inherited", inherited.default === undefined);
	check("a member without thinking levels leaves the group without any", groupThinking({ name: "g", models: ["a", "missing"] }, map) === undefined);
	check("an empty intersection yields no thinking", groupThinking({ name: "g", models: ["a", "c"] }, { a: { levels: ["high"] }, c: { levels: ["low"] } }) === undefined);
	const explicit = groupThinking({ name: "g", models: ["a"], thinking: { levels: ["off", "high"], default: "high" } }, map);
	check("an explicit group config wins", JSON.stringify(explicit) === JSON.stringify({ levels: ["off", "high"], default: "high" }), JSON.stringify(explicit));
	check("an explicit empty config opts out", JSON.stringify(groupThinking({ name: "g", models: ["a"], thinking: { levels: [] } }, map)) === JSON.stringify({ levels: [] }));
	check("a group without members has no inherited thinking", groupThinking({ name: "g", models: [] }, map) === undefined);
}

// ------------------------------------------------------------- settings store
{
	const home = await mkdtemp(join(tmpdir(), "flapi-think-"));
	const store = new SettingsStore(join(home, "settings.json"));
	await store.load();
	const saved = await store.update({
		thinking: {
			"p/m": { levels: ["high", "low", "bogus"], default: "high" },
			"p/n": { levels: [] },
			bad: { levels: "x" }
		},
		groups: [
			{ name: "g1", models: ["p/m"], thinking: { levels: ["off", "medium"], default: "medium" } },
			{ name: "g2", models: ["p/m"], thinking: { levels: [] } },
			{ name: "g3", models: ["p/m"] }
		]
	});
	check("settings keep normalized thinking", JSON.stringify(saved.thinking["p/m"]) === JSON.stringify({ levels: ["low", "high"], default: "high" }) && JSON.stringify(saved.thinking["p/n"]) === JSON.stringify({ levels: [] }) && saved.thinking.bad === undefined, JSON.stringify(saved.thinking));
	const g1 = saved.groups.find((g) => g.name === "g1");
	const g2 = saved.groups.find((g) => g.name === "g2");
	const g3 = saved.groups.find((g) => g.name === "g3");
	check("group thinking survives normalization", g1?.thinking?.default === "medium" && JSON.stringify(g2?.thinking) === JSON.stringify({ levels: [] }), JSON.stringify({ g1, g2 }));
	check("groups without thinking stay undefined", g3 !== undefined && !("thinking" in g3), JSON.stringify(g3));
	const reread = new SettingsStore(join(home, "settings.json"));
	await reread.load();
	check("thinking survives a reload", JSON.stringify(reread.get("thinking")["p/m"]) === JSON.stringify({ levels: ["low", "high"], default: "high" }));
	const onDisk = JSON.parse(await readFile(join(home, "settings.json"), "utf8"));
	check("settings file stores thinking and group thinking", onDisk.thinking?.["p/m"]?.default === "high" && onDisk.groups.find((g) => g.name === "g1")?.thinking?.default === "medium");
	check("normalizeGroup drops malformed thinking instead of failing", normalizeGroup({ name: "x", models: ["m"], thinking: "high" })?.thinking === undefined);
	const groups = normalizeGroups([{ name: "x", models: ["m"], thinking: { levels: ["low"], default: "low" } }]);
	check("normalizeGroups keeps valid thinking", groups[0]?.thinking?.default === "low");
	await rm(home, { recursive: true, force: true });
}

// ------------------------------------------------------------- adapter metadata
{
	const base = toPiModel("http://127.0.0.1:1/v1", {
		wire: "p/m", displayName: "P · M",
		thinking: { levels: ["off", "low", "medium", "high"], default: "high" }
	});
	check("model advertises reasoning", base.reasoning === true && base.compat?.supportsReasoningEffort === true && typeof base.thinkingLevelMap === "object");
	check("pi-ai exposes the configured levels", JSON.stringify(getSupportedThinkingLevels(base)) === JSON.stringify(["off", "low", "medium", "high"]), JSON.stringify(getSupportedThinkingLevels(base)));
	const noOff = toPiModel("http://127.0.0.1:1/v1", { wire: "p/n", displayName: "P · N", thinking: { levels: ["low", "high"] } });
	check("a model without off offers only thinking levels", JSON.stringify(getSupportedThinkingLevels(noOff)) === JSON.stringify(["low", "high"]), JSON.stringify(getSupportedThinkingLevels(noOff)));
	const plain = toPiModel("http://127.0.0.1:1/v1", { wire: "p/plain", displayName: "P · Plain" });
	check("unconfigured models expose no reasoning", plain.reasoning === false && plain.compat?.supportsReasoningEffort === false && plain.thinkingLevelMap === undefined && JSON.stringify(getSupportedThinkingLevels(plain)) === JSON.stringify(["off"]));
	const disabled = toPiModel("http://127.0.0.1:1/v1", { wire: "p/off", displayName: "P · Off", thinking: { levels: [] } });
	check("an explicitly disabled config exposes no reasoning", disabled.reasoning === false && disabled.compat?.supportsReasoningEffort === false);
}

// ------------------------------------------------------------- adapter runtime
{
	const captured = [];
	const server = createServer(async (req, res) => {
		const chunks = [];
		for await (const c of req) chunks.push(c);
		try { captured.push(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { captured.push({}); }
		res.setHeader("content-type", "application/json");
		res.end(JSON.stringify({
			id: "c", object: "chat.completion", created: 1, model: "m",
			choices: [{ index: 0, message: { role: "assistant", content: "OK" }, finish_reason: "stop" }],
			usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }
		}));
	});
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
	const catalog = [
		{ wire: "p/m", displayName: "P · M", kind: "extra", thinking: { levels: ["off", "low", "high"], default: "high" } },
		{ wire: "p/plain", displayName: "P · Plain", kind: "extra" }
	];
	const { adapter } = createFreellmapiAdapter({ baseUrl: () => baseUrl, enabled: () => true, catalog: () => catalog, hidden: () => [] });
	const info = await adapter.resolveModel("freellmapi", "p/m");
	const plainInfo = await adapter.resolveModel("freellmapi", "p/plain");
	check("resolveModel reports efforts and default", JSON.stringify(info.reasoning?.efforts?.map((e) => e.id)) === JSON.stringify(["off", "low", "high"]) && info.reasoning?.defaultEffort === "high", JSON.stringify(info.reasoning));
	check("resolveModel keeps plain models without reasoning", plainInfo.reasoning === undefined);
	const user = { id: "u1", role: "user", content: [{ type: "text", text: "hi" }], source: { kind: "user" } };
	const run = async (model, reasoningEffort) => {
		captured.length = 0;
		const call = await adapter.prepareCall("freellmapi", model);
		const options = { provider: "freellmapi", model, messages: [user], signal: AbortSignal.timeout(8000), ...(reasoningEffort === undefined ? {} : { reasoningEffort }) };
		try {
			for await (const chunk of call.stream(options)) { if (chunk.type === "error") throw new Error(JSON.stringify(chunk)); }
		} catch (error) { return { error: error instanceof Error ? error.message : String(error), body: captured[0] }; }
		return { error: undefined, body: captured[0] };
	};
	const byDefault = await run("p/m", undefined);
	check("default effort is sent when DSH names none", byDefault.error === undefined && byDefault.body?.reasoning_effort === "high", byDefault.error ?? JSON.stringify(byDefault.body));
	const explicit = await run("p/m", "low");
	check("an explicit effort overrides the default", explicit.body?.reasoning_effort === "low", JSON.stringify(explicit.body));
	const off = await run("p/m", "off");
	check("explicit off sends no reasoning_effort", off.body !== undefined && !("reasoning_effort" in off.body), JSON.stringify(off.body));
	const plain = await run("p/plain", undefined);
	check("unconfigured models send no reasoning_effort", plain.body !== undefined && !("reasoning_effort" in plain.body), JSON.stringify(plain.body));
	await new Promise((resolve) => server.close(resolve));
}

// ------------------------------------------------------------- bridge forwarding
{
	const requests = [];
	const upstream = createServer(async (req, res) => {
		const chunks = [];
		for await (const c of req) chunks.push(c);
		let body = {};
		try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* ignore */ }
		requests.push({ url: req.url, body });
		const messages = JSON.stringify(body.messages ?? []);
		const content = messages.includes("评审") ? "1" : (body.model === "judge" && messages.includes("【回答")) ? "1" : `OK:${body.model}`;
		res.setHeader("content-type", "application/json");
		res.end(JSON.stringify({ id: "c", object: "chat.completion", created: 1, model: body.model, choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] }));
	});
	await new Promise((resolve) => upstream.listen(0, "127.0.0.1", resolve));
	const upstreamBase = `http://127.0.0.1:${upstream.address().port}`;
	const catalog = [
		{ wire: "p/m1", displayName: "P · M1", kind: "extra", thinking: { levels: ["off", "low", "high"] } },
		{ wire: "p/m2", displayName: "P · M2", kind: "extra", thinking: { levels: ["off", "medium", "high"] } },
		{ wire: "p/m3", displayName: "P · M3", kind: "extra", thinking: { levels: [] } },
		{ wire: "p/m4", displayName: "P · M4", kind: "extra" },
		{ wire: "p/judge", displayName: "P · Judge", kind: "extra", thinking: { levels: ["off", "low", "medium", "high"], default: "medium" } }
	];
	const groups = [
		{ name: "g-best", models: ["p/m1", "p/m2"], strategy: "best_of", enabled: true }
	];
	const bridge = await startChatBridge({
		catalog: () => catalog,
		groups: () => groups,
		extraProviders: () => [{ id: "p", name: "P", baseUrl: upstreamBase, apiKey: "k", enabled: true }],
		judgeModel: () => "p/judge"
	});
	const post = async (body) => {
		const response = await fetch(`${bridge.baseUrl}/chat/completions`, {
			method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body)
		});
		return { status: response.status, text: await response.text() };
	};
	const ask = async (model, reasoning_effort) => {
		requests.length = 0;
		const body = { model, stream: false, messages: [{ role: "user", content: "hi" }], ...(reasoning_effort === undefined ? {} : { reasoning_effort }) };
		const out = await post(body);
		return { out, sent: requests[0]?.body };
	};

	const clamped = await ask("p/m1", "xhigh");
	check("bridge clamps an unsupported high level", clamped.out.status === 200 && clamped.sent?.reasoning_effort === "high", JSON.stringify(clamped.sent ?? clamped.out));
	const mediumOnM1 = await ask("p/m1", "medium");
	check("bridge moves an unsupported level up to the next offered one", mediumOnM1.sent?.reasoning_effort === "high", JSON.stringify(mediumOnM1.sent));
	const off = await ask("p/m1", "off");
	check("bridge removes reasoning_effort for off", off.sent !== undefined && !("reasoning_effort" in off.sent), JSON.stringify(off.sent));
	const none = await ask("p/m1", undefined);
	check("bridge forwards no reasoning_effort when absent", none.sent !== undefined && !("reasoning_effort" in none.sent), JSON.stringify(none.sent));
	const disabled = await ask("p/m3", "high");
	check("bridge drops reasoning_effort for a disabled member", disabled.out.status === 200 && disabled.sent !== undefined && !("reasoning_effort" in disabled.sent), JSON.stringify(disabled.sent ?? disabled.out));
	const unconfigured = await ask("p/m4", "high");
	check("bridge passes reasoning_effort through for an unconfigured member", unconfigured.sent?.reasoning_effort === "high", JSON.stringify(unconfigured.sent));

	requests.length = 0;
	const groupOut = await post({ model: "g-best", stream: false, messages: [{ role: "user", content: "hi" }], reasoning_effort: "high" });
	const memberBodies = requests.map((r) => r.body);
	const m1 = memberBodies.find((b) => b.model === "m1");
	const m2 = memberBodies.find((b) => b.model === "m2");
	const judge = memberBodies.find((b) => b.model === "judge");
	check("group request reaches the members and the judge", groupOut.status === 200 && m1 !== undefined && m2 !== undefined && judge !== undefined, JSON.stringify({ status: groupOut.status, text: groupOut.text.slice(0, 120), models: memberBodies.map((b) => b.model) }));
	check("group members receive the requested effort", m1?.reasoning_effort === "high" && m2?.reasoning_effort === "high", JSON.stringify({ m1: m1?.reasoning_effort, m2: m2?.reasoning_effort }));
	check("the judge uses its own configured default", judge?.reasoning_effort === "medium", JSON.stringify(judge?.reasoning_effort ?? memberBodies));
	await bridge.close();
	await new Promise((resolve) => upstream.close(resolve));
}

console.log(`RESULT: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
