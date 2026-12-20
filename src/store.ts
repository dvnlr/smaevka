import type { SQLiteDatabase } from "expo-sqlite";
import catalog from "./catalog.json";
import { Diary, Entry, Exercise, check, validate, key } from "./model";
type Header = Omit<Diary, "entries" | "exercises">;
export function store(db: SQLiteDatabase, uuid: () => string) {
  function get<T>(k: string): T | undefined {
    const r = db.getFirstSync<{ value: string }>(
      "select value from settings where k=?",
      k,
    );
    if (r) return JSON.parse(r.value);
  }
  function put(k: string, v: unknown) {
    db.runSync(
      "insert or replace into settings values(?,?)",
      k,
      JSON.stringify(v),
    );
  }
  function transaction<T>(fn: () => T) {
    db.execSync("BEGIN IMMEDIATE");
    try {
      const r = fn();
      db.execSync("COMMIT");
      return r;
    } catch (e) {
      db.execSync("ROLLBACK");
      throw e;
    }
  }
  db.execSync("PRAGMA busy_timeout=5000; PRAGMA foreign_keys=ON;");
  transaction(() => {
    const version = db.getFirstSync<{ user_version: number }>(
      "pragma user_version",
    )!.user_version;
    check(version <= 1, "Обновите приложение для чтения базы.");
    if (!version)
      db.execSync(`
 CREATE TABLE settings(k text primary key,value text not null);
 CREATE TABLE exercises(id text primary key,name text not null,normalized text unique);
 CREATE TABLE entries(id text primary key,exercise text references exercises(id),date text,pos integer unique,grams integer,reps integer,source text);
 CREATE INDEX day ON entries(date);
 CREATE INDEX history ON entries(exercise,date);
 PRAGMA user_version=1;`);
  });
  function read(): Diary | undefined {
    const header = get<Header>("header");
    if (!header) return;
    return {
      ...header,
      exercises: db.getAllSync<Exercise>(
        "select id,name from exercises order by rowid",
      ),
      entries: db
        .getAllSync<Omit<Entry, "source"> & { source: string | null }>(
          "select * from entries order by pos",
        )
        .map(({ source, ...e }) =>
          source ? { ...e, source: JSON.parse(source) } : e,
        ),
    };
  }
  function addExercise(x: Exercise) {
    db.runSync(
      "insert into exercises values(?,?,?)",
      x.id,
      x.name,
      key(x.name),
    );
  }
  function save(e: Entry) {
    db.runSync(
      "insert into entries values(?,?,?,?,?,?,?) on conflict(id) do update set exercise=excluded.exercise,date=excluded.date,grams=excluded.grams,reps=excluded.reps",
      e.id,
      e.exercise,
      e.date,
      e.pos,
      e.grams,
      e.reps,
      e.source ? JSON.stringify(e.source) : null,
    );
  }
  function replace(data?: Diary, remote?: string) {
    return transaction(() => {
      const old = read();
      const d = validate(
        data ?? {
          schema: 1,
          kind: "backup",
          created: new Date().toISOString(),
          version: 1,
          diary: uuid(),
          meta: {},
          exercises: catalog,
          entries: [],
        },
      );
      if (d.kind === "import") {
        check(
          !old?.entries.length && !get("imported"),
          "Перенос доступен только один раз в пустой журнал.",
        );
        check(
          !old?.exercises.some(
            (x) => !d.exercises.some((y) => key(y.name) === key(x.name)),
          ),
          "Сначала сохраните свой справочник. Для переноса нужен пустой журнал без собственных упражнений.",
        );
      }
      if (d.meta.dataset) put("imported", true);
      const { entries, exercises, ...header } = d;
      db.execSync("delete from entries; delete from exercises;");
      exercises.forEach(addExercise);
      entries.forEach(save);
      put("header", {
        ...header,
        diary: remote ? d.diary : uuid(),
        kind: "backup",
        version: Math.max(old?.version ?? 0, d.version) + 1,
        created: new Date().toISOString(),
      });
      const actual = read()!;
      check(
        actual.entries.length === entries.length &&
          exercises.every(
            (x, i) =>
              x.id === actual.exercises[i].id &&
              x.name === actual.exercises[i].name,
          ),
      );
      entries.forEach((e, i) => {
        const r = actual.entries[i];
        check(
          e.id === r.id &&
            e.exercise === r.exercise &&
            e.pos === r.pos &&
            e.date === r.date &&
            e.grams === r.grams &&
            e.reps === r.reps &&
            JSON.stringify(e.source) === JSON.stringify(r.source),
          "Расхождение при записи строки " + e.pos,
        );
      });
      put("sync", { head: remote, queued: true });
      return actual;
    });
  }
  function change(
    action: { exercise: Exercise } | { entry: Entry } | { remove: string },
  ) {
    return transaction(() => {
      const h = get<Header>("header")!;
      if ("exercise" in action) addExercise(action.exercise);
      else if ("remove" in action)
        db.runSync("delete from entries where id=?", action.remove);
      else save(action.entry);
      put("header", {
        ...h,
        version: h.version + 1,
        created: new Date().toISOString(),
      });
      return validate(read()!);
    });
  }
  return {
    get,
    put,
    transaction,
    snapshot: () => transaction(read),
    replace,
    change,
  };
}
