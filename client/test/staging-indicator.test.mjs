import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { renderToStaticMarkup } from "react-dom/server";
import { frontendEnv, readConfig } from "../../tools/hosted-staging/config.cjs";

const config = readConfig();
const staging = frontendEnv(config);
const identity = { environment: "staging", deploymentId: config.deploymentId };

// Exercise the real entry point without starting Socket.IO or contacting a server.
async function startup(t, env, origin = config.frontendUrl, response = identity) {
  const events = [];
  const root = {};
  const server = await createServer({
    root: import.meta.dirname + "/..",
    configFile: false,
    envDir: false,
    ssr: { noExternal: ["react-dom"] },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    plugins: [{
      name: "startup-fixtures",
      enforce: "pre",
      resolveId(id) {
        if (id === "./App" || id === "react-dom/client") return "\0" + id;
      },
      load(id) {
        if (id === "\0./App") return 'window.loaded(); export default () => "Application"';
        if (id === "\0react-dom/client") return "export default { createRoot: root => root }";
      },
    }],
  });
  t.after(() => server.close());
  Object.assign(server.config.env, env);
  const done = new Promise(resolve => {
    root.render = tree => resolve(renderToStaticMarkup(tree));
    Object.defineProperty(root, "textContent", { set: resolve });
  });
  globalThis.window = { location: { origin }, loaded: () => events.push("app") };
  globalThis.document = { getElementById: () => root };
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  t.mock.method(globalThis, "fetch", async url => {
    events.push(url);
    return { ok: true, json: async () => response };
  });
  await server.ssrLoadModule("/src/main.jsx");
  return { html: await done, events };
}

test("verified staging starts the app with a single environment label", async t => {
  const { html, events } = await startup(t, staging);
  assert.deepEqual(events, [config.backendUrl + "/api/deployment", "app"]);
  assert.match(html, /<header[^>]*>STAGING<\/header>Application/);
});

test("production starts without a staging probe or label", async t => {
  const { html, events } = await startup(t, { VITE_DEPLOYMENT_ENV: "production" });
  assert.deepEqual(events, ["app"]);
  assert.equal(html, "Application");
});

for (const [reason, origin, data, events] of [
  ["wrong origin", "https://other.invalid", identity, []],
  ["wrong identity", config.frontendUrl, { ...identity, deploymentId: "wrong-stage" }, [config.backendUrl + "/api/deployment"]],
]) {
  test(reason + " prevents both app import and staging label", async t => {
    const result = await startup(t, staging, origin, data);
    assert.deepEqual(result.events, events);
    assert.equal(result.html, "Staging configuration unavailable or mismatched. No account or signaling connection was started.");
  });
}
