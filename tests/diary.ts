import { summarize } from "../src/chart";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { store } from "../src/store";
import {
  repeatedImport,
  validate,
  stats,
  parseWeight,
  parseReps,
  Diary,
} from "../src/model";
import { pack, unpack, due, plan, parseName } from "../src/backup";
function open(path = ":memory:") {
  const sqlite = new DatabaseSync(path);
  const db = store(
    {
      execSync: (s: string) => sqlite.exec(s),
      runSync: (s: string, ...p: any[]) => sqlite.prepare(s).run(...p),
      getFirstSync: (s: string, ...p: any[]) => sqlite.prepare(s).get(...p),
      getAllSync: (s: string) =>
        sqlite
          .prepare(s)
          .all()
          .map((row) => ({ ...row })),
    } as any,
    randomUUID,
  );
  return { ...db, close: () => sqlite.close() };
}
const e = {
  id: "a",
  exercise: "ex1",
  grams: 90700,
  reps: 10,
  date: "2026-03-11",
  pos: 1,
};
test("Десятичный ввод", () => {
  assert.equal(parseWeight("90,7"), 90700);
  assert.equal(parseWeight("90.75"), 90750);
  for (const v of ["-2", "0", "1.002", "1e2", ""])
    assert.equal(parseWeight(v), 0);
  for (const v of ["", "0", "3.2", "-1"]) assert.equal(parseReps(v), 0);
});
test("Сохранение на диске, перезапуск, правка и удаление", () => {
  const dir = mkdtempSync(tmpdir() + "/kach-test-");
  const a = open(dir + "/d");
  a.replace();
  a.change({ entry: e });
  a.close();
  const b = open(dir + "/d");
  assert.equal(stats(b.snapshot()!.entries).volume, 907000);
  const v = b.snapshot()!.version;
  b.change({ exercise: { id: "b", name: "Жим вверх" } });
  assert.throws(() =>
    b.change({ exercise: { id: "c", name: " ЖИМ  вверх " } }),
  );
  assert.throws(() => b.change({ entry: { ...e, reps: -1 } }));
  assert.equal(b.snapshot()!.version, v + 1);
  const d = b.change({
    entry: { ...e, exercise: "b", date: "2026-03-12", reps: 9 },
  });
  assert.equal(d.entries[0].exercise, "b");
  assert.equal(summarize(d.entries, "b", 30, "2026-04-11").points.length, 0);
  assert.equal(summarize(d.entries, "b", 30, "2026-04-10").points.length, 1);
  assert.equal(b.change({ remove: e.id }).entries.length, 0);
  b.close();
  rmSync(dir, { recursive: true });
});
test(
  "Сверка каждой строки и перенос на чистую установку",
  { skip: !existsSync("private/history.json") },
  () => {
    const src: Diary = validate(
      JSON.parse(readFileSync("private/history.json", "utf8")),
    );
    const a = open(),
      b = open();
    const d = a.replace(src);
    assert.deepEqual(d.entries, src.entries);
    assert.deepEqual(d.exercises, src.exercises);
    assert.throws(() => a.replace(src));
    const repeated = repeatedImport(d);
    assert.ok(repeated);
    const rows = d.entries.filter(
      (x) =>
        x.date === repeated.date &&
        x.exercise === d.exercises.find((ex) => ex.name === repeated.name)?.id,
    );
    assert.equal(rows.length, 2);
    const point = summarize(rows, rows[0].exercise, 30, repeated.date)
      .points[0];
    assert.deepEqual(point.values, [
      Math.max(...rows.map((x) => x.grams)) / 1000,
      stats(rows).reps,
      stats(rows).volume / 1000,
    ]);
    assert.throws(() => validate({ ...src, entries: src.entries.slice(1) }));
    const updated = a.change({ entry: { ...e, pos: 9999 } });
    const bytes = pack(updated);
    const restored = b.replace(unpack(bytes));
    assert.deepEqual(restored.entries, updated.entries);
    assert.deepEqual(restored.meta, src.meta);
    assert.throws(() =>
      b.replace({ ...updated, entries: [{ ...e, exercise: "unknown" }] }),
    );
    assert.deepEqual(b.snapshot(), restored);
    assert.throws(() => unpack(bytes.slice(0, 40)));
  },
);
test("Сутки, повторы отправки и конфликт версий", () => {
  const db = open(),
    d = db.replace(),
    s = { at: 1, version: d.version };
  const day = 86400000;
  assert.equal(due(s, d, day + 2), false);
  const next = db.change({ entry: e });
  assert.equal(due(s, next, day), false);
  assert.equal(due(s, next, day + 1), true);
  assert.equal(due({ ...s, queued: true }, next, 50), true);
  assert.equal(due({ ...s, queued: true, retry: 60 }, next, 50), false);
  const hash = "f".repeat(64),
    f = parseName({ name: "k_a_1_10_" + hash + ".json.gz", size: 10 })!;
  assert.equal(plan(s, [f], hash).conflict, true);
  assert.equal(plan({ ...s, pending: f.name }, [f], hash).existing, f);
  assert.equal(plan({ ...s, head: f.name }, [f], hash).conflict, false);
});
import { transfer, Target, Sync } from "../src/backup";
import { createHash } from "node:crypto";
test("Очередь Диска — без сети, потеря ответа, одновременная правка, ротация и отзыв прав", async () => {
  const db = open();
  let d = db.replace(),
    state: Sync = {},
    uploads = 0;
  const files = new Map<string, Uint8Array>();
  const target: Target = {
    persist: (s) => {
      state = structuredClone(s);
    },
    active: () => true,
    connected: async () => false,
    hash: async (bytes) => createHash("sha256").update(bytes).digest("hex"),
    list: async () =>
      Promise.all(
        [...files.keys()]
          .reverse()
          .map(async (name) => parseName(await target.info(name))!),
      ),
    upload: async (name, bytes) => {
      files.set(name, bytes);
      uploads++;
      if (uploads === 1) throw Error("Потерян ответ");
    },
    info: async (name) => ({
      name,
      size: files.get(name)!.length,
      sha256: await target.hash(files.get(name)!),
    }),
    download: async (f) => unpack(files.get(f.name)!),
    remove: async (n) => {
      files.delete(n);
    },
  };
  const send = () => transfer(state, d, true, target);
  await send();
  assert.equal(state.queued, true);
  assert.equal(uploads, 0);
  target.connected = async () => true;
  await assert.rejects(send);
  assert.equal(state.tries, 1);
  await send();
  await send();
  assert.equal(uploads, 1);
  const old = (d = db.change({ entry: e }));
  const upload = target.upload;
  target.upload = async (n, b) => {
    d = db.change({ entry: { ...e, reps: 15 } });
    await upload(n, b);
  };
  await send();
  assert.equal(state.version, old.version);
  assert.notEqual(state.version, d.version);
  target.upload = upload;
  for (let i = 1; i <= 9; i++) {
    d = db.change({ entry: { ...e, reps: i } });
    await send();
  }
  assert.equal(files.size, 7);
  assert.equal(
    (await target.download((await target.list())[0])).entries[0].reps,
    9,
  );
  target.list = async () => {
    throw Error("Доступ отозван");
  };
  d = db.change({ remove: e.id });
  await assert.rejects(send);
  assert.equal(state.error, "Доступ отозван");
  assert.equal(files.size, 7);
});
test("Рекорд при равном весе, промежуток без тренировки и пустой период", () => {
  const rows = [
    e,
    { ...e, reps: 15, pos: 2 },
    { ...e, date: "2026-03-19", grams: 80000, pos: 3 },
  ];
  assert.equal(stats(rows).best?.reps, 15);
  const points = summarize(rows, e.exercise, 0, "2026-03-20").points;
  assert.equal(points.length, 2);
  assert.deepEqual(points[0].values, [90.7, 25, 2267.5]);
  assert.equal(summarize([], e.exercise, 30, "2026-03-20").points.length, 0);
});
test("Откат транзакции при совпадении порядковых номеров и при неверных ссылках", () => {
  const db = open();
  db.replace();
  const original = db.change({ entry: e });
  assert.throws(() => db.change({ entry: { ...e, id: "different" } }));
  assert.throws(() => db.change({ entry: { ...e, exercise: "missing" } }));
  assert.deepEqual(db.snapshot(), original);
});
test(
  "Тот же перенос после удаления и восстановления не возвращает строки",
  { skip: !existsSync("private/history.json") },
  () => {
    const src = JSON.parse(readFileSync("private/history.json", "utf8"));
    const db = open();
    db.replace(src);
    const empty = db.replace({ ...db.snapshot()!, entries: [] });
    const fresh = open();
    fresh.replace(unpack(pack(empty)));
    assert.throws(() => fresh.replace(src));
    assert.deepEqual(fresh.snapshot()?.entries, []);
  },
);
