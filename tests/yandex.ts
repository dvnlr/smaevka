import test from "node:test";
import assert from "node:assert/strict";
import { authorizationUrl, tokenBody } from "../src/yandex-oauth";

test("Яндекс выбирает зарегистрированный Callback URL, код и verifier не попадают в URL", () => {
  const url = new URL(authorizationUrl("demo", "challenge", "random"));
  assert.equal(url.origin, "https://oauth.yandex.ru");
  assert.equal(url.pathname, "/authorize");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    response_type: "code",
    client_id: "demo",
    scope: "cloud_api:disk.app_folder",
    code_challenge: "challenge",
    code_challenge_method: "S256",
    state: "random",
  });
});
test("Обмен кода Яндекса без Client Secret и redirect_uri", () => {
  const body = new URLSearchParams(tokenBody("demo", "001234", "test-_~"));
  assert.deepEqual(Object.fromEntries(body), {
    grant_type: "authorization_code",
    client_id: "demo",
    code: "001234",
    code_verifier: "test-_~",
  });
});
