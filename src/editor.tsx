import { useRef, useState } from "react";
import { View, Pressable, Alert, Keyboard } from "react-native";

import { TextInput, ScrollView } from "react-native";
import { randomUUID } from "expo-crypto";
import {
  Diary,
  Entry,
  Exercise,
  normalize,
  key,
  chronological,
  parseWeight,
  parseReps,
  display,
  result,
  kg,
} from "./model";
import { db } from "./db";
import { T, Action, Link, Dates, row, useColors } from "./ui";
export type Draft = { date: string; edit?: Entry; repeat?: Entry };
export function Editor({
  data,
  draft,
  update,
  close,
}: {
  data: Diary;
  draft: Draft;
  update: (d: Diary) => void;
  close: () => void;
}) {
  const c = useColors(),
    locked = useRef(false);
  const initial = draft.edit ?? draft.repeat;
  const [date, setDate] = useState(draft.date),
    [calendar, setCalendar] = useState(false),
    [selected, select] = useState(initial?.exercise),
    [q, search] = useState(""),
    [w, weight] = useState(initial ? kg(initial.grams) : ""),
    [n, reps] = useState(draft.edit ? String(draft.edit.reps) : ""),
    [attempt, tried] = useState(false);
  const sorted = [...data.entries].sort(chronological).reverse();
  const previous = (id: string, d: string) =>
    sorted.find(
      (e) => e.exercise === id && e.date < d && e.id !== draft.edit?.id,
    );
  const recent = [...new Set(sorted.map((e) => e.exercise))];
  const options = [...data.exercises].sort(
    (a, b) =>
      (recent.indexOf(a.id) + 1 || Infinity) -
      (recent.indexOf(b.id) + 1 || Infinity),
  );
  const exercise = options.find((x) => x.id === selected);
  const last = selected && previous(selected, date);
  const grams = parseWeight(w),
    count = parseReps(n);
  function choose(x: Exercise) {
    Keyboard.dismiss();
    select(x.id);
    search("");
    if (!draft.edit) {
      const old = previous(x.id, date);
      weight(old ? kg(old.grams) : "");
    }
  }
  function commit(fn: () => Diary, done = true) {
    if (locked.current) return false;
    locked.current = true;
    try {
      update(fn());
      if (done) {
        Keyboard.dismiss();
        close();
      } else locked.current = false;
      return true;
    } catch {
      locked.current = false;
      Alert.alert(
        "Не удалось сохранить",
        "Ввод сохранён на экране. Проверьте данные и повторите.",
      );
    }
  }
  function save() {
    tried(true);
    if (!selected || !grams || !count || !Number.isSafeInteger(grams * count))
      return;
    commit(() =>
      db.change({
        entry: {
          id: randomUUID(),
          pos: (data.entries.at(-1)?.pos ?? 0) + 1,
          ...draft.edit,
          date,
          exercise: selected,
          grams,
          reps: count,
        },
      }),
    );
  }
  const field = {
    backgroundColor: c.bg,
    color: c.ink,
    borderRadius: 15,
    padding: 14,
    fontSize: 21,
    minHeight: 58,
  };
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ gap: 14, paddingBottom: 110 }}
    >
      <View style={{ ...row, justifyContent: "space-between" }}>
        <T bold size={23}>
          {calendar
            ? "Дата"
            : exercise
              ? draft.edit
                ? "Изменить"
                : "Новый подход"
              : "Упражнение"}
        </T>
        <Link label="Закрыть" run={close} />
      </View>
      {calendar ? (
        <>
          <Dates
            date={date}
            select={(s) => {
              setDate(s);
              setCalendar(false);
              if (selected && !initial) {
                const prev = previous(selected, s);
                weight(prev ? kg(prev.grams) : "");
              }
            }}
          />
          <Link label="Назад" run={() => setCalendar(false)} />
        </>
      ) : exercise ? (
        <>
          <View
            style={{
              ...row,
              justifyContent: "space-between",
              flexWrap: "wrap",
            }}
          >
            <Link label={exercise.name + "  ▾"} run={() => select(undefined)} />
            <Link
              label={display(date)}
              run={() => {
                Keyboard.dismiss();
                setCalendar(true);
              }}
            />
          </View>
          <T muted size={14}>
            {last
              ? "Было " + display(last.date) + "  ·  " + result(last)
              : "Нет записей за предыдущие дни"}
          </T>
          <View style={row}>
            {["Вес, кг", "Повторы"].map((label, i) => (
              <View key={label} style={{ flex: 1, gap: 8 }}>
                <T bold>{label}</T>
                <TextInput
                  accessibilityLabel={label}
                  style={field}
                  placeholder="—"
                  placeholderTextColor={c.dim}
                  keyboardType={i ? "number-pad" : "decimal-pad"}
                  value={i ? n : w}
                  onChangeText={i ? reps : weight}
                  onSubmitEditing={i ? save : undefined}
                />
                {attempt && !(i ? count : grams) ? (
                  <T size={13} color={c.danger}>
                    {i ? "Целое от 1" : "Например 90,75"}
                  </T>
                ) : null}
              </View>
            ))}
          </View>
          {attempt && !Number.isSafeInteger(grams * count) && (
            <T color={c.danger}>Слишком большое значение</T>
          )}
          <Action label="Сохранить" run={save} />
          {draft.edit && (
            <Link
              danger
              label="Удалить запись"
              run={() =>
                Alert.alert("Удалить запись?", result(draft.edit!), [
                  { text: "Отмена" },
                  {
                    text: "Удалить",
                    style: "destructive",
                    onPress: () =>
                      commit(() => db.change({ remove: draft.edit!.id })),
                  },
                ])
              }
            />
          )}
        </>
      ) : (
        <>
          <TextInput
            style={field}
            placeholderTextColor={c.dim}
            placeholder="Поиск или новое название"
            value={q}
            onChangeText={search}
          />
          {key(q) && !options.some((x) => key(x.name) === key(q)) ? (
            <Action
              label={"＋ Добавить «" + normalize(q) + "»"}
              run={() => {
                const x = { name: normalize(q), id: randomUUID() };
                if (commit(() => db.change({ exercise: x }), false)) choose(x);
              }}
            />
          ) : null}
          <T muted size={14}>
            {q
              ? "Результаты поиска"
              : recent.length
                ? "Сначала недавние"
                : "Все упражнения"}
          </T>
          {options
            .filter((x) => key(x.name).includes(key(q)))
            .map((x) => (
              <Pressable
                key={x.id}
                style={{
                  minHeight: 46,
                  borderBottomWidth: 1,
                  borderColor: c.line,
                }}
                onPress={() => choose(x)}
              >
                <T size={18} bold>
                  {x.name}
                </T>
              </Pressable>
            ))}
        </>
      )}
    </ScrollView>
  );
}
