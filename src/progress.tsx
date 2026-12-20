import { useMemo, useState } from "react";
import { View, Pressable } from "react-native";
import { Chart } from "./chart-view";
import { periods, summarize } from "./chart";
import { Diary, chronological, display, result, stats } from "./model";
import { Card, row, T, useColors, Link } from "./ui";
function latest(entries: Diary["entries"]) {
  return entries.reduce<Diary["entries"][number] | undefined>(
    (prev, e) => (!prev || chronological(prev, e) < 0 ? e : prev),
    undefined,
  );
}
function Switch({
  items,
  value,
  set,
}: {
  items: string[];
  value: number;
  set: (n: number) => void;
}) {
  const c = useColors();
  return (
    <View
      style={{
        ...row,
        gap: 3,
        backgroundColor: c.line,
        borderRadius: 14,
        padding: 4,
      }}
    >
      {items.map((s, i) => (
        <Pressable
          key={s}
          onPress={() => set(i)}
          style={{
            flex: 1,
            borderRadius: 11,
            minHeight: 42,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: i === value ? c.card : "transparent",
          }}
        >
          <T size={14} bold color={i === value ? c.green : c.dim}>
            {s}
          </T>
        </Pressable>
      ))}
    </View>
  );
}
export function Progress({ data, end }: { data: Diary; end: string }) {
  const c = useColors();
  const [exercise, choose] = useState(
    () => latest(data.entries)?.exercise ?? data.exercises[0].id,
  );
  const [p, period] = useState(3),
    [m, metric] = useState(0),
    [list, show] = useState(false);
  const highlights = useMemo(() => {
    const all = data.entries.filter((e) => e.exercise === exercise);
    return [latest(all), stats(all).best];
  }, [data, exercise]);
  const summary = useMemo(
    () => summarize(data.entries, exercise, periods[p], end),
    [data, exercise, p, end],
  );
  return (
    <>
      <Card style={{ paddingVertical: 8 }}>
        <Pressable
          style={{ ...row, justifyContent: "space-between", minHeight: 44 }}
          onPress={() => show(!list)}
        >
          <View style={{ flex: 1 }}>
            <T size={21} bold>
              {data.exercises.find((e) => e.id === exercise)?.name}
            </T>
          </View>
          <T color={c.green} size={22}>
            {list ? "▴" : "▾"}
          </T>
        </Pressable>
        {list &&
          data.exercises.map((e) => (
            <Link
              key={e.id}
              label={e.name}
              run={() => {
                choose(e.id);
                show(false);
              }}
            />
          ))}
      </Card>
      <Switch
        items={["30 дней", "90 дней", "Год", "Всё время"]}
        value={p}
        set={(i) => {
          period(i);
        }}
      />
      <Switch items={["Вес", "Повторы", "Объём"]} value={m} set={metric} />
      <Card style={{ padding: 14 }}>
        {summary.points.length ? (
          <Chart
            key={[exercise, p, end, data.version].join("/")}
            summary={summary}
            metric={m}
          />
        ) : (
          <T muted>Нет записей. Выбери другой период или упражнение.</T>
        )}
      </Card>
      {highlights.map(
        (e, i) =>
          e && (
            <Card key={i}>
              <T muted>
                {i ? "Рекорд по весу" : "Последний подход"} · {display(e.date)}
              </T>
              <T bold size={21}>
                {result(e)}
              </T>
            </Card>
          ),
      )}
    </>
  );
}
