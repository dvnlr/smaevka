import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { summarize, periods } from "../src/chart";
import type { Diary } from "../src/model";
const entry = (date: string, grams = 10000, reps = 10) => ({
  id: date,
  date,
  exercise: "x",
  grams,
  reps,
  pos: 1,
});

test("Дневные значения, пауза между днями и границы 30 дней", () => {
  const dates = ["2026-01-01", "2026-01-02", "2026-01-31", "2026-02-01"];
  const { points } = summarize(
    dates.map((date) => entry(date)),
    "x",
    30,
    "2026-01-31",
  );
  assert.deepEqual(
    points.map((p) => p.label),
    ["02.01.2026", "31.01.2026"],
  );
  assert.equal(points[1].index - points[0].index, 29);
});
test("Воскресенье и понедельник относятся к разным неделям", () => {
  const { points } = summarize(
    [entry("2026-03-15"), entry("2026-03-16")],
    "x",
    90,
    "2026-03-18",
  );
  assert.equal(points.length, 2);
  assert.equal(points[1].label, "16.03 – 18.03.2026");
});
test("Сначала суммируются подходы за день, затем считаются средние по тренировочным дням", () => {
  const { points } = summarize(
    [
      entry("2026-01-01", 80000, 5),
      entry("2026-01-01", 60000, 10),
      entry("2026-01-14", 90000, 5),
      entry("2026-03-03"),
    ],
    "x",
    365,
    "2026-03-04",
  );
  assert.equal(points[0].label, "янв 2026");
  assert.deepEqual(points[0].values, [90, 10, 725]);
  assert.equal(points[1].index - points[0].index, 2);
});
test("Двадцать лет по десять подходов каждый день", () => {
  const rows = Array.from({ length: 7305 }, (_, i) =>
    entry(new Date(Date.UTC(2000, 0, i + 1)).toISOString().slice(0, 10)),
  ).flatMap((e) => Array(10).fill(e));
  const { points, days, scale } = summarize(rows, "x", 0, "2019-12-31");
  assert.equal(days, 7305);
  assert.equal(points.length, 10);
  assert.equal(scale.step, 24);
  assert.equal(
    points.reduce((sum, p) => sum + p.count, 0),
    days,
  );
  assert.ok(points.every((p) => p.values[1] === 100));
});
test(
  "История из таблицы сохраняет каждый день и рекорды",
  { skip: !existsSync("private/history.json") },
  () => {
    const data: Diary = JSON.parse(
      readFileSync("private/history.json", "utf8"),
    );
    const end = data.entries
      .map((e) => e.date)
      .sort()
      .at(-1)!;
    for (const x of data.exercises) {
      const rows = data.entries.filter((e) => e.exercise === x.id);
      for (const period of periods) {
        const summary = summarize(rows, x.id, period, end);
        assert.ok(summary.points.length <= (period === 30 ? 30 : 14));
        if (period === 0) {
          assert.equal(summary.days, new Set(rows.map((e) => e.date)).size);
          assert.equal(
            Math.max(...summary.points.map((p) => p.values[0])),
            Math.max(...rows.map((e) => e.grams / 1000)),
          );
        }
      }
    }
  },
);
