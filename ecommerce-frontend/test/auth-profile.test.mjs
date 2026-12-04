import assert from "node:assert/strict";
import test from "node:test";
import { ApiError, createApiClient } from "../src/services/api/client.js";
import { loadProfile } from "../src/services/api/profile.js";
import { isAuthEmail } from "../src/services/isAuthEmail.js";

const base = "http://127.0.0.1:3000/api/v1";
const result = (body, status = 200) => Response.json(body, { status });

test("normaliza las barras finales de la URL de la API sin cambiar el prefijo", async () => {
  const request = createApiClient(base + "///", async (url) => {
    assert.equal(url, base + "/auth/me");
    return result({ data: "ok" });
  });
  assert.equal(await request("/auth/me"), "ok");
});

test("login y recuperación validan la misma forma de correo", () => {
  for (const value of ["a@example.invalid", "a+test@shop.example.invalid"]) assert.equal(isAuthEmail(value), true);
  for (const value of ["@example.invalid", "a@@example.invalid", "a@example", "a@.invalid", "a@example.", "a b@example.invalid"]) {
    assert.equal(isAuthEmail(value), false);
  }
});

test("uses a refreshed token once on expiration and never follows redirects", async () => {
  const attempts = [];
  const user = { async getIdToken(refresh) { return refresh ? "fresh" : "initial"; } };
  const request = createApiClient(base, async (url, options) => {
    attempts.push([url, options.headers.Authorization, options.redirect]);
    return attempts.length === 1
      ? result({ error: { code: "TOKEN_EXPIRED" } }, 401)
      : result({ data: { rol: "CLIENTE" } });
  });
  assert.deepEqual(await request("/auth/me", { user }), { rol: "CLIENTE" });
  assert.deepEqual(attempts, [
    [base + "/auth/me", "Bearer initial", "error"],
    [base + "/auth/me", "Bearer fresh", "error"],
  ]);
});

test("does not send bearer tokens to an insecure remote URL or retry revoked tokens", async () => {
  const user = { async getIdToken() { return "fixture"; } };
  const reject = createApiClient("http://api.example.invalid/api/v1", () => assert.fail("unexpected fetch"));
  await assert.rejects(reject("/auth/me", { user }), { code: "API_CONFIG" });
  let calls = 0;
  const revoked = createApiClient(base, async () => {
    calls++;
    return result({ error: { code: "TOKEN_REVOKED" } }, 401);
  });
  await assert.rejects(revoked("/auth/me", { user }), { code: "TOKEN_REVOKED" });
  assert.equal(calls, 1);
});

test("loads an existing profile without synchronizing it", async () => {
  const paths = [];
  const profile = { rol: "CLIENTE" };
  const request = async (path) => { paths.push(path); return profile; };
  assert.equal(await loadProfile({}, {}, request), profile);
  assert.deepEqual(paths, ["/auth/me"]);
});

test("synchronizes only missing profiles and sends only an optional name", async () => {
  const paths = [];
  const request = async (path, options) => {
    paths.push([path, options.method, options.body]);
    if (path === "/auth/me") throw new ApiError(403, "PROFILE_REQUIRED");
    return { rol: "CLIENTE" };
  };
  await loadProfile({ uid: "fake" }, { name: "Ejemplo" }, request);
  assert.deepEqual(paths, [
    ["/auth/me", undefined, undefined],
    ["/auth/sync", "POST", { nombre_completo: "Ejemplo" }],
  ]);
  for (const [status, code] of [[403, "ACCOUNT_DISABLED"], [409, "EMAIL_CONFLICT"], [503, "AUTH_UNAVAILABLE"]]) {
    await assert.rejects(loadProfile({}, {}, async (path) => {
      assert.equal(path, "/auth/me");
      throw new ApiError(status, code);
    }), { code });
  }
});
