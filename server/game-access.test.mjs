import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

test("game login: no additional credential, fixed redirect, no cached sessions", async t => {
  const dir = await mkdtemp(join(tmpdir(), "samlamp-game-access-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "package.json"), '{"type":"module"}');
  await writeFile(join(dir, "auth-me.js"), `
    export async function onRequestGet({ mode }) {
      if (mode === "offline") throw new Error("unavailable");
      if (mode === "bad") return new Response("not JSON");
      return Response.json({
        ok: true, loggedIn: mode === "valid", username: "testuser",
        transient: mode === "retry",
      }, {headers: mode === "expired" ? {"Set-Cookie":"dsh_session=; Max-Age=0"} : {}});
    }
  `);
  await writeFile(join(dir, "game-access.js"),
    await readFile(new URL("../edge-functions/api/game-access.js", import.meta.url), "utf8"));
  const api = await import(pathToFileURL(join(dir, "game-access.js")).href);
  const call = (mode, method = "GET", uri = "/xjyt.html") => {
    const request = new Request("https://example.test/api/game-access", {
      method, headers: { "x-forwarded-uri": uri },
    });
    return api[method === "POST" ? "onRequestPost" : "onRequestGet"]({ request, mode });
  };
  for (const method of ["GET", "POST"]) {
    const response = await call("valid", method);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.match(response.headers.get("cache-control"), /no-store/);
    for (const mode of ["offline", "bad", "retry"]) {
      assert.equal((await call(mode, method)).status, 503);
    }
  }
  const expired = await call("expired", "GET", "/xjyt.html?next=ignored");
  assert.equal(expired.status, 303);
  assert.equal(expired.headers.get("location"), "/profile.html?next=xjyt.html");
  assert.match(expired.headers.get("set-cookie"), /Max-Age=0/);
  assert.equal((await call("guest", "GET", "/game.12345678.js")).status, 401);
  assert.equal((await call("guest", "POST")).status, 401);

  for (const path of ["/bengyiba", "/bengyiba/", "/bengyiba/index.html"]) {
    const guest = await call("guest", "GET", path);
    assert.equal(guest.status, 303);
    assert.equal(guest.headers.get("location"), "/profile.html?next=bengyiba%2F");
    assert.match(guest.headers.get("cache-control"), /no-store/);
    assert.equal((await call("valid", "GET", path)).status, 200);
    assert.equal((await call("offline", "GET", path)).status, 503);
  }
  const link = await call("guest", "GET", "/bengyiba/?challenge=BY1-123456-HABCD&next=ignored");
  const login = new URL(link.headers.get("location"), "https://example.test");
  assert.equal(login.searchParams.get("next"), "bengyiba/?challenge=BY1-123456-HABCD");
  const bad = await call("guest", "GET", "/bengyiba/?challenge=invalid");
  assert.equal(bad.headers.get("location"), "/profile.html?next=bengyiba%2F");
  assert.equal((await call("guest", "GET", "/bengyiba/game.js")).status, 401);
  assert.equal((await call("valid", "GET", "/bengyiba/game.js")).status, 200);
});
