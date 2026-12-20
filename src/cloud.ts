import { authorizationUrl, tokenBody } from "./yandex-oauth";
import * as Secure from "expo-secure-store";
import * as Auth from "expo-auth-session";
import * as Task from "expo-task-manager";
import * as Background from "expo-background-task";
import * as Network from "expo-network";
import * as Crypto from "expo-crypto";
import { fetch } from "expo/fetch";
import { db } from "./db";
import { check, Diary } from "./model";
import { Sync, Remote, parseName, unpack, transfer, due } from "./backup";
const task = "kachalka-daily",
  tokenKey = "disk-token";
const endpoint = "https://cloud-api.yandex.net/v1/disk";
export const status = () => db.get<Sync>("sync") ?? {};
export const account = () => db.get<string>("account");
export const client = () =>
  db.get<string>("client") || process.env.EXPO_PUBLIC_YANDEX_CLIENT_ID || "";
const hash = async (bytes: Uint8Array) =>
  Array.from(
    new Uint8Array(
      await Crypto.digest(
        Crypto.CryptoDigestAlgorithm.SHA256,
        new Uint8Array(bytes),
      ),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
async function request(url: string, options: Parameters<typeof fetch>[1] = {}) {
  const controller = new AbortController(),
    timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const r = await fetch(url, { ...options, signal: controller.signal });
    if (!r.ok)
      throw Error(
        [401, 403].includes(r.status)
          ? "Проверь доступ к папке приложения и подключи Диск заново."
          : r.status === 507
            ? "Освободи место на Диске."
            : "Ошибка Диска (" + r.status + "). Повтори позже.",
      );
    return r;
  } finally {
    clearTimeout(timeout);
  }
}
async function api(path: string, method = "GET") {
  const token = await Secure.getItemAsync(tokenKey);
  check(token, "Подключи Диск заново.");
  return request(endpoint + path, {
    method,
    headers: { Authorization: "OAuth " + token },
  });
}
const path = (name: string) => encodeURIComponent("app:/" + name);
async function link(name: string, action: string) {
  const { href } = await (
    await api("/resources/" + action + "?path=" + path(name))
  ).json();
  check(typeof href === "string" && href.startsWith("https://"));
  return href;
}
export async function list() {
  const all: Remote[] = [];
  for (let offset = 0; ; offset += 100) {
    const { _embedded } = await (
      await api("/resources?path=app%3A%2F&limit=100&offset=" + offset)
    ).json();
    for (const item of _embedded.items) {
      const f = parseName(item);
      if (f) all.push(f);
    }
    if (
      offset + _embedded.items.length >= _embedded.total ||
      !_embedded.items.length
    )
      break;
  }
  return all.sort((a, b) => b.time - a.time);
}
export async function download(f: Remote) {
  const bytes = new Uint8Array(
    await (await request(await link(f.name, "download"))).arrayBuffer(),
  );
  check(
    bytes.length === f.size && (await hash(bytes)) === f.hash,
    "Контрольная сумма не совпала. Выбери предыдущую копию.",
  );
  const d = unpack(bytes);
  check(d.diary === f.diary && d.entries.length === f.count);
  return d;
}
async function register() {
  if (!(await Task.isTaskRegisteredAsync(task)))
    await Background.registerTaskAsync(task, { minimumInterval: 1440 });
}
const verificationUri = "https://oauth.yandex.ru/verification_code";
const pendingKey = "disk-pending-login";
export async function pendingClient() {
  const raw = await Secure.getItemAsync(pendingKey);
  return raw ? (JSON.parse(raw).clientId as string) : undefined;
}
export function cancelCode() {
  return Secure.deleteItemAsync(pendingKey);
}
export async function requestCode(clientId: string) {
  check(clientId.trim(), "Укажи Client ID приложения Яндекса.");
  const request = new Auth.AuthRequest({
    clientId,
    redirectUri: verificationUri,
    responseType: Auth.ResponseType.Code,
    usePKCE: true,
    codeChallengeMethod: Auth.CodeChallengeMethod.S256,
    scopes: ["cloud_api:disk.app_folder"],
  });
  // Expo requires redirectUri to initialise PKCE. The Yandex request below
  // intentionally uses the server-side default instead of Expo's redirect.
  const { codeChallenge, state } = await request.getAuthRequestConfigAsync();
  check(
    request.codeVerifier && codeChallenge && state,
    "Не удалось подготовить авторизацию.",
  );
  const url = authorizationUrl(clientId, codeChallenge, state);
  await Secure.setItemAsync(
    pendingKey,
    JSON.stringify({ clientId, verifier: request.codeVerifier }),
  );
  return url;
}
export async function confirmCode(code: string) {
  check(code.trim(), "Введи код со страницы Яндекса.");
  const saved = await Secure.getItemAsync(pendingKey);
  check(saved, "Запроси код заново.");
  const { clientId, verifier } = JSON.parse(saved);
  const files = await exchange(clientId, code.trim(), verifier);
  await cancelCode();
  return files;
}
async function exchange(clientId: string, code: string, verifier: string) {
  const response = await fetch("https://oauth.yandex.ru/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenBody(clientId, code, verifier),
  }).catch(() => {
    throw Error("Проверь подключение к интернету и повтори вход.");
  });
  const payload = await response.json();
  if (!response.ok) {
    if (payload.error === "invalid_client")
      throw Error("Проверь Client ID в карточке Яндекс OAuth.");
    if (payload.error === "invalid_grant")
      throw Error("Код недействителен или истёк. Запроси новый код.");
    throw Error(
      "Яндекс не подтвердил вход. Проверь Client ID и разрешение для папки приложения.",
    );
  }
  const accessToken = payload.access_token;
  check(accessToken, "Яндекс не вернул токен. Попробуй подключиться заново.");
  await Secure.setItemAsync(tokenKey, accessToken);
  try {
    const files = await list();
    let name = "Яндекс Диск";
    try {
      const { user } = await (await api("?fields=user")).json();
      name = user.login || user.display_name || name;
    } catch {}
    db.put("client", clientId);
    db.put("sync", { blocked: files.length > 0, queued: true });
    db.put("account", name);
    await register();
    return files;
  } catch (e) {
    await disconnect();
    throw e;
  }
}
let job: Promise<void> | undefined;
export async function disconnect() {
  db.put("account", null);
  await Secure.deleteItemAsync(tokenKey);
  await cancelCode();
  await job?.catch(() => {});
  db.put("sync", {});
  if (await Task.isTaskRegisteredAsync(task))
    await Background.unregisterTaskAsync(task);
}
export async function install(d?: Diary, remote?: string) {
  await job?.catch(() => {});
  return db.replace(d, remote);
}
export async function separate() {
  const d = db.snapshot();
  return install(d);
}
async function push(manual: boolean) {
  if (!account()) return;
  const header = db.get<Diary>("header");
  if (!header || (!manual && !due(status(), header, Date.now()))) return;
  const d = db.snapshot();
  if (!d) return;
  return transfer(status(), d, manual, {
    persist: (s) => db.put("sync", s),
    connected: async () => !!(await Network.getNetworkStateAsync()).isConnected,
    active: () => !!account(),
    hash,
    list,
    upload: async (name, bytes) => {
      await request(await link(name, "upload"), {
        method: "PUT",
        body: new Uint8Array(bytes),
        headers: { "Content-Type": "application/gzip" },
      });
    },
    info: async (name) => (await api("/resources?path=" + path(name))).json(),
    download,
    remove: async (name) => {
      await api("/resources?path=" + path(name), "DELETE");
    },
  });
}
const listeners = new Set<() => void>();
export function watchSync(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
export function sync(manual = false): Promise<void> {
  if (job && manual) return job.catch(() => {}).then(() => sync(true));
  if (!job)
    job = push(manual).finally(() => {
      job = undefined;
      listeners.forEach((cb) => cb());
    });
  return job;
}
Task.defineTask(task, async () => {
  try {
    await sync();
    return Background.BackgroundTaskResult.Success;
  } catch {
    return Background.BackgroundTaskResult.Failed;
  }
});
