// End-to-end check of the engine host: start, list, stop.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const lib = "file:///C:/Users/zjk64/.dsh/profiles/desktop/vendor/dsh-connect-freellmapi/lib/";
const { EngineHost, resolveEngineBinary, renderEngineConfig } = await import(lib + "engine-host.js");

let passed = 0, failed = 0;
const check = (name, cond, detail) => {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name, detail ?? ""); }
};

console.log("== config rendering ==");
{
  const yaml = renderEngineConfig({ port: 8317, apiKeys: ["k1", "k2"], authDir: "/tmp/auth" });
  check("config has version", yaml.includes("config-version: 8"));
  check("config has both keys", yaml.includes("k1") && yaml.includes("k2"));
  check("config binds loopback", yaml.includes("127.0.0.1"));
  check("config has auth dir", yaml.includes("/tmp/auth"));
  let threw = false;
  try { renderEngineConfig({ port: 1, apiKeys: [], authDir: "/tmp/a" }); } catch { threw = true; }
  check("empty key list refuses to render", threw);
  const withProxy = renderEngineConfig({ port: 1, apiKeys: ["k"], authDir: "/a", proxyUrl: "http://127.0.0.1:7890" });
  check("proxy url rendered", withProxy.includes("proxy-url"));
}

console.log("== binary resolution ==");
{
  const bin = resolveEngineBinary({});
  check("binary resolved", typeof bin === "string" && bin.length > 0, bin);
  check("binary exists", bin !== undefined);
}

console.log("== engine lifecycle ==");
const dir = await mkdtemp(join(tmpdir(), "flapi-engine-"));
{
  const host = new EngineHost({ logger: { warn() {} } });
  check("not running before start", host.running === false);
  const started = await host.start({
    engineDir: dir,
    port: 0, // let the OS pick? engine needs a real port, so use a fixed high one
    apiKey: "e2e-test-key",
    authDir: join(dir, "auth")
  }).catch((error) => ({ ok: false, error: String(error) }));
  // port 0 is not supported by the engine config; retry on a fixed port.
  let result = started;
  if (!result.ok) {
    result = await host.start({ engineDir: dir, port: 18317, apiKey: "e2e-test-key", authDir: join(dir, "auth") });
  }
  check("engine started", result.ok === true, JSON.stringify(result));
  check("engine reports running", host.running === true);
  check("engine port set", typeof host.port === "number", String(host.port));
  const models = await host.models();
  check("models is an array", Array.isArray(models), JSON.stringify(models).slice(0, 120));
  await host.stop();
  check("stopped", host.running === false);
}

await rm(dir, { recursive: true, force: true });
console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
// Do NOT call process.exit here: the engine binary spawns its own children, and
// tearing the process down while those handles close trips libuv on Windows.
// Setting exitCode lets the event loop drain naturally instead.
process.exitCode = failed === 0 ? 0 : 1;
