import { sha256 } from "js-sha256";
import { sheetFingerprint } from "./import.json";
export type Exercise = { id: string; name: string };
export type Entry = {
  id: string;
  exercise: string;
  date: string;
  grams: number;
  reps: number;
  pos: number;
  source?: {
    row: number;
    volume: string | null;
    quantity: string;
    weight: string;
  };
};
export type Diary = {
  schema: 1;
  kind: "backup" | "import";
  diary: string;
  version: number;
  created: string;
  exercises: Exercise[];
  entries: Entry[];
  meta: { dataset?: string; extra?: unknown };
};
export const normalize = (s: string) => s.trim().replace(/\s+/g, " ");
export const key = (s: string) => normalize(s).toLowerCase();
export function today(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const display = (date: string) => date.split("-").reverse().join(".");
export const kg = (g: number) => String(g / 1000).replace(".", ",");
export const result = (e: Entry) => kg(e.grams) + " кг × " + e.reps;
export function parseWeight(s: string) {
  const v = s.trim().replace(",", ".");
  const g = Math.round(Number(v) * 1000);
  return /^\d+(\.\d{1,2})?$/.test(v) && Number.isSafeInteger(g) && g > 0
    ? g
    : 0;
}
export function parseReps(s: string) {
  const n = Number(s);
  return /^\d+$/.test(s.trim()) && Number.isSafeInteger(n) && n > 0 ? n : 0;
}
export const chronological = (a: Entry, b: Entry) =>
  a.date.localeCompare(b.date) || a.pos - b.pos;
export function stats(rows: Entry[]) {
  let reps = 0,
    volume = 0,
    best: Entry | undefined;
  for (const e of rows) {
    reps += e.reps;
    volume += e.grams * e.reps;
    if (
      !best ||
      e.grams > best.grams ||
      (e.grams === best.grams && e.reps >= best.reps)
    )
      best = e;
  }
  return { reps, volume, best };
}
export function check(
  ok: unknown,
  message = "Файл повреждён или имеет неизвестный формат.",
): asserts ok {
  if (!ok) throw new Error(message);
}
const id = (s: string) =>
  typeof s === "string" && /^[a-zA-Z0-9-]{1,80}$/.test(s);
const positive = (v: number) => Number.isSafeInteger(v) && v > 0;
export function validate(d: Diary) {
  check(
    d.schema === 1 &&
      ["import", "backup"].includes(d.kind) &&
      id(d.diary) &&
      positive(d.version) &&
      Number.isFinite(Date.parse(d.created)) &&
      d.meta &&
      typeof d.meta === "object" &&
      Array.isArray(d.exercises) &&
      d.exercises.length &&
      Array.isArray(d.entries),
  );
  const names = new Set<string>(),
    ids = new Set<string>(),
    used = new Set<string>();
  for (const e of d.exercises) {
    check(
      id(e.id) &&
        !ids.has(e.id) &&
        typeof e.name === "string" &&
        key(e.name) &&
        !names.has(key(e.name)),
    );
    ids.add(e.id);
    names.add(key(e.name));
  }
  let pos = 0;
  for (const e of d.entries) {
    check(
      id(e.id) &&
        !used.has(e.id) &&
        ids.has(e.exercise) &&
        positive(e.pos) &&
        e.pos > pos &&
        positive(e.grams) &&
        e.grams % 10 === 0 &&
        positive(e.reps) &&
        positive(e.grams * e.reps) &&
        /^\d{4}-\d\d-\d\d$/.test(e.date) &&
        Number.isFinite(Date.parse(e.date)) &&
        new Date(e.date).toISOString().slice(0, 10) === e.date,
      "Ошибка в записи " + (used.size + 1),
    );
    pos = e.pos;
    used.add(e.id);
  }
  if (d.kind === "import") {
    // The fingerprint covers the complete original export without publishing its contents.
    const rows = [
      ...d.exercises.map((x) => [x.id, x.name]),
      ...d.entries.map((e) => [
        e.pos,
        e.date,
        e.exercise,
        e.grams,
        e.reps,
        e.source?.volume,
      ]),
    ];
    check(
      d.meta.dataset === "sheet-v1" &&
        sha256(JSON.stringify(rows)) === sheetFingerprint &&
        d.entries.every(
          (e) =>
            e.source?.row === e.pos &&
            e.id === "sheet1-" + e.pos &&
            Number(e.source.quantity) === e.reps &&
            parseWeight(e.source.weight) === e.grams,
        ),
      "Данные переноса расходятся с исходной таблицей.",
    );
  }
  return d;
}

export function repeatedImport(d?: Diary) {
  if (!d?.meta.dataset) return;
  const seen = new Map<string, Entry>();
  for (const e of d.entries) {
    if (!e.source) continue;
    const k = e.date + "/" + e.exercise;
    const previous = seen.get(k);
    if (previous)
      return {
        date: e.date,
        name: d.exercises.find((x) => x.id === e.exercise)?.name,
        results: [previous, e].map(result).join(" и "),
      };
    seen.set(k, e);
  }
}
