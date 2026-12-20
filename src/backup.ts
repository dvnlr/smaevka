import { gzipSync, gunzipSync, strFromU8, strToU8 } from "fflate";
import { check, Diary, validate } from "./model";
export type Sync = {
  head?: string;
  queued?: boolean;
  at?: number;
  version?: number;
  error?: string;
  tries?: number;
  retry?: number;
  pending?: string;
  blocked?: boolean;
};
export type Remote = {
  name: string;
  size: number;
  sha256?: string;
  diary: string;
  time: number;
  count: number;
  hash: string;
};
export function parseName(file: {
  name: string;
  size: number;
  sha256?: string;
}): Remote | undefined {
  const m = /^k_([A-Za-z0-9-]+)_(\d+)_(\d+)_([a-f0-9]{64})\.json\.gz$/.exec(
    file.name,
  );
  if (m)
    return {
      ...file,
      diary: m[1],
      time: Number(m[2]),
      count: Number(m[3]),
      hash: m[4],
    };
}
export function due(s: Sync, d: Diary, now: number) {
  return (
    !s.blocked &&
    (!s.retry || s.retry <= now) &&
    d.version !== s.version &&
    (s.queued || !s.at || now - s.at >= 86400000)
  );
}
export const pack = (d: Diary) =>
  gzipSync(strToU8(JSON.stringify(d)), { mtime: 0 });
export function unpack(bytes: Uint8Array) {
  check(
    bytes.length >= 18 &&
      new DataView(bytes.buffer, bytes.byteOffset).getUint32(
        bytes.length - 4,
        true,
      ) < 50000000,
  );
  const d = validate(JSON.parse(strFromU8(gunzipSync(bytes))));
  check(d.kind === "backup");
  return d;
}
export function plan(s: Sync, files: Remote[], hash: string) {
  const head = files[0]?.name;
  return {
    conflict: !!head && head !== s.head && head !== s.pending,
    existing: files.find((f) => f.hash === hash && f.name === s.pending),
  };
}
export interface Target {
  persist(s: Sync): void;
  connected(): Promise<boolean>;
  active(): boolean;
  hash(bytes: Uint8Array): Promise<string>;
  list(): Promise<Remote[]>;
  upload(name: string, bytes: Uint8Array): Promise<void>;
  info(name: string): Promise<{ name: string; size: number; sha256?: string }>;
  download(file: Remote): Promise<Diary>;
  remove(name: string): Promise<void>;
}
export async function transfer(
  s: Sync,
  d: Diary,
  manual: boolean,
  target: Target,
) {
  if (manual) {
    check(!s.blocked, "Сначала выбери копию или создай отдельный дневник.");
    s.queued = true;
    s.retry = 0;
    target.persist(s);
  }
  if (d.version === s.version) {
    if (s.queued) target.persist({ ...s, queued: false });
    return;
  }
  if (!due(s, d, Date.now())) return;
  try {
    if (!(await target.connected())) {
      target.persist({
        ...s,
        queued: true,
        error: "Нет сети. Копия в очереди.",
      });
      return;
    }
    const bytes = pack(d),
      digest = await target.hash(bytes);
    const files = (await target.list()).filter((f) => f.diary === d.diary);
    const { existing, conflict } = plan(s, files, digest);
    if (conflict) {
      target.persist({
        ...s,
        blocked: true,
        error:
          "На Диске другая версия. Восстанови её или создай отдельный дневник.",
      });
      return;
    }
    const name =
      existing?.name ??
      [
        "k",
        d.diary,
        Math.max(Date.now(), (files[0]?.time ?? 0) + 1),
        d.entries.length,
        digest,
      ].join("_") + ".json.gz";
    if (!existing) {
      s.pending = name;
      target.persist(s);
      await target.upload(name, bytes);
    }
    const info = await target.info(name);
    check(info.size === bytes.length, "Размер копии не совпал.");
    if (info.sha256)
      check(info.sha256 === digest, "Контрольная сумма копии не совпала.");
    else await target.download(parseName(info)!);
    if (!target.active()) return;
    target.persist({ version: d.version, head: name, at: Date.now() });
    const valid = files.filter((f) => f.name !== name && f.sha256 === f.hash);
    for (const f of valid.slice(6)) {
      if (!target.active()) break;
      await target.remove(f.name).catch(() => {});
    }
  } catch (e) {
    const tries = (s.tries ?? 0) + 1;
    target.persist({
      ...s,
      queued: true,
      tries,
      retry: Date.now() + Math.min(3600000, 30000 * 2 ** (tries - 1)),
      error: e instanceof Error ? e.message : "Повтори отправку позже.",
    });
    throw e;
  }
}
