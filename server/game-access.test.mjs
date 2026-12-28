import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("game access requires a session and passcode, then rate-limits failures", async t => {
  const dir = await mkdtemp(join(tmpdir(), "samlamp-game-access-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, "api"));
  await writeFile(join(dir, "package.json"), '{"type":"module"}');
  await writeFile(join(dir, "api", "auth-me.js"), `
    export async function onRequestGet({request}) {
      return Response.json({loggedIn:request.headers.get("x-test-auth") === "yes"});
    }
  `);
  await writeFile(join(dir, "api", "game-access.js"),
    await readFile(new URL("../edge-functions/api/game-access.js", import.meta.url), "utf8"));
  const { onRequestPost, onRequestGet } = await import(pathToFileURL(join(dir, "api", "game-access.js")).href);
  const key = "test-only-secret";
  const call = async ({ ip = "192.0.2.5", auth = true, supplied = key, configured = key } = {}) => {
    const headers = { "content-type": "application/json", "x-real-ip": ip };
    if (auth) headers["x-test-auth"] = "yes";
    const request = new Request("https://example.test/api/game-access", {
      method: "POST", headers, body: JSON.stringify({ key: supplied }),
    });
    return onRequestPost({ request, env: { SAMLAMP_GAME_ACCESS_KEY: configured } });
  };

  assert.equal((await call({ auth: false })).status, 401);
  assert.equal((await call({ configured: "" })).status, 503);
  assert.equal((await call({ supplied: "wrong" })).status, 403);
  assert.equal((await call()).status, 200);
  for (let n = 0; n < 8; n++) assert.equal((await call({ ip: "192.0.2.9", supplied: "wrong" })).status, 403);
  assert.equal((await call({ ip: "192.0.2.9" })).status, 429);
  assert.equal((await onRequestGet({ request: new Request("https://example.test/api/game-access") })).status, 405);
});
