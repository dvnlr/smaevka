import { Image, Modal, KeyboardAvoidingView, Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useEffect, useRef, useState } from "react";
import {
  View,
  Pressable,
  ScrollView,
  AppState,
  BackHandler,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, router } from "expo-router";
import {
  CalendarDays,
  ChartNoAxesCombined,
  Dumbbell,
  Settings2,
  Pencil,
  ArrowLeft,
} from "lucide-react-native";
import { addNetworkStateListener } from "expo-network";
import { db } from "../src/db";
import { sync } from "../src/cloud";
import {
  today,
  display,
  stats,
  kg,
  result,
  Diary,
  repeatedImport,
} from "../src/model";
import { Editor, Draft } from "../src/editor";
import { Progress } from "../src/progress";
import { Settings } from "../src/settings";
import { Card, T, Link, Action, row, useColors, Dates } from "../src/ui";
const mascot = require("../assets/mascot.png");
const tabs = ["Сегодня", "История", "Прогресс"];
export default function Home() {
  const c = useColors(),
    [data, update] = useState(db.snapshot),
    [now, time] = useState(today),
    [selected, select] = useState(now),
    [draft, edit] = useState<Draft>(),
    [settings, show] = useState(false);
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const page = Number(tab) || 0,
    scroll = useRef<ScrollView>(null);
  function go(i: number) {
    show(false);
    router.setParams({ tab: String(i) });
    scroll.current?.scrollTo({ y: 0, animated: false });
  }
  function history(date: string) {
    select(date);
    go(1);
  }
  function finish(d: Diary) {
    update(d);
    go(0);
  }
  useEffect(() => {
    const refresh = () => {
      time(today());
      sync().catch(() => {});
    };
    refresh();
    const timer = setInterval(() => {
      if (AppState.currentState === "active") refresh();
    }, 30000);
    const app = AppState.addEventListener("change", (s) => {
      if (s === "active") refresh();
    });
    const net = addNetworkStateListener((s) => {
      if (s.isConnected) refresh();
    });
    return () => {
      clearInterval(timer);
      app.remove();
      net.remove();
    };
  }, [data?.diary]);
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (draft) edit(undefined);
      else if (settings) show(false);
      else if (page) go(0);
      else return false;
      return true;
    });
    return () => listener.remove();
  }, [draft, settings, page]);
  const date = page === 1 ? selected : now;
  const repeated = !page && repeatedImport(data);
  const days = [...new Set(data?.entries.map((e) => e.date))].sort();
  const entries = data?.entries.filter((e) => e.date === date) ?? [];
  const groups = [...new Set(entries.map((e) => e.exercise))];
  const { volume, reps } = stats(entries);
  const last = days.filter((s) => s < now).at(-1);
  const add = () => edit({ date });
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      {(data || settings) && (
        <View
          style={{
            ...row,
            paddingHorizontal: 20,
            paddingVertical: 10,
            justifyContent: "space-between",
          }}
        >
          <View style={{ ...row, flex: 1 }}>
            {!settings && page === 0 && (
              <Image
                accessibilityLabel="Смаевка"
                source={mascot}
                style={{ width: 44, height: 44 }}
              />
            )}
            <T size={29} bold>
              {settings ? (data ? "Настройки" : "Восстановление") : tabs[page]}
            </T>
          </View>
          <Pressable
            accessibilityLabel={settings ? "Назад" : "Настройки"}
            onPress={() => {
              show(!settings);
              scroll.current?.scrollTo({ y: 0 });
            }}
            style={{
              width: 46,
              height: 46,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: c.card,
              borderRadius: 24,
            }}
          >
            {settings ? (
              <ArrowLeft color={c.ink} />
            ) : (
              <Settings2 color={c.ink} />
            )}
          </Pressable>
        </View>
      )}
      <ScrollView
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 18,
          paddingTop: 8,
          paddingBottom: 32,
          gap: 14,
          flexGrow: 1,
        }}
      >
        {settings ? (
          <Settings data={data} finish={finish} cloudOnly={!data} />
        ) : !data ? (
          <View style={{ flex: 1, justifyContent: "center", gap: 15 }}>
            <View
              style={{
                backgroundColor: "#12382d",
                borderRadius: 30,
                padding: 26,
                gap: 14,
                marginBottom: 12,
              }}
            >
              <Image source={mascot} style={{ width: 112, height: 112 }} />
              <T size={37} bold color="white">
                Смаевка
              </T>
              <T color="#c9e6d9" size={18}>
                Дневник тренировок
              </T>
              <T color="#c9e6d9">
                Записывай подходы без интернета и следи за прогрессом.
              </T>
            </View>
            <Settings finish={finish} />
            <Action
              label="Восстановить с Диска"
              secondary
              run={() => show(true)}
            />
            <Action
              label="Начать с нуля"
              secondary
              run={() => finish(db.replace())}
            />
          </View>
        ) : page === 2 ? (
          <Progress data={data} end={now} />
        ) : (
          <>
            {page === 1 && (
              <Card style={{ padding: 7 }}>
                <Dates dates={days} date={date} select={select} />
              </Card>
            )}
            <Card style={{ backgroundColor: "#12382d", padding: 21, gap: 18 }}>
              <T color="#c8e8d9" bold>
                {new Date(date + "T12:00:00").toLocaleDateString("ru-RU", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                })}
              </T>
              <View>
                <T color="#8cf3bc" size={37} bold>
                  {kg(volume)} кг
                </T>
                <T color="#c8e8d9" size={14}>
                  Объём за день
                </T>
              </View>
              <View style={{ ...row, justifyContent: "space-between" }}>
                {["Упражнений", "Подходов", "Повторов"].map((s, i) => (
                  <View key={s}>
                    <T color="white" bold size={23}>
                      {[groups.length, entries.length, reps][i]}
                    </T>
                    <T color="#c8e8d9" size={13}>
                      {s}
                    </T>
                  </View>
                ))}
              </View>
            </Card>
            {!entries.length && (
              <Card>
                <T size={19} bold>
                  Записей пока нет
                </T>
                <T muted>Нажми «Добавить», чтобы записать вес и повторения.</T>
              </Card>
            )}
            {!page && last && (
              <Link
                label={"Последняя тренировка · " + display(last) + " →"}
                run={() => history(last)}
              />
            )}
            {groups.map((id) => {
              const rows = entries.filter((e) => e.exercise === id);
              return (
                <Card key={id}>
                  <T bold size={20}>
                    {data.exercises.find((x) => x.id === id)?.name}
                  </T>
                  {rows.map((e, i) => (
                    <Pressable
                      key={e.id}
                      onPress={() => edit({ date, edit: e })}
                      style={{
                        ...row,
                        minHeight: 52,
                        borderBottomWidth: 1,
                        borderColor: c.line,
                      }}
                    >
                      <T muted>{i + 1}</T>
                      <View style={{ flex: 1 }}>
                        <T size={20} bold>
                          {result(e)}
                        </T>
                      </View>
                      <Pencil size={18} color={c.dim} />
                    </Pressable>
                  ))}
                  <Link
                    label="＋ Ещё подход"
                    run={() => edit({ date, repeat: rows.at(-1) })}
                  />
                </Card>
              );
            })}
            {repeated && (
              <Card>
                <T muted>
                  При переносе сохранены две записи за один день. Упражнение «
                  {repeated.name}».
                </T>
                <Link
                  label={`Проверить ${display(repeated.date)} →`}
                  run={() => history(repeated.date)}
                />
              </Card>
            )}
          </>
        )}
      </ScrollView>
      {data && !settings && (
        <>
          {page !== 2 && (
            <View style={{ paddingHorizontal: 18, paddingVertical: 10 }}>
              <Action label="＋ Добавить" run={add} />
            </View>
          )}
          <View style={{ ...row, backgroundColor: c.card, paddingVertical: 8 }}>
            {[Dumbbell, CalendarDays, ChartNoAxesCombined].map((Icon, i) => (
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: page === i }}
                onPress={() => go(i)}
                key={i}
                style={{
                  flex: 1,
                  alignItems: "center",
                  gap: 4,
                  paddingVertical: 4,
                }}
              >
                <Icon size={24} color={page === i ? c.green : c.dim} />
                <T
                  size={13}
                  color={page === i ? c.green : c.dim}
                  bold={page === i}
                >
                  {tabs[i]}
                </T>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {draft && data && (
        <Modal
          transparent
          animationType="slide"
          onRequestClose={() => edit(undefined)}
        >
          <GestureHandlerRootView style={{ flex: 1 }}>
            <KeyboardAvoidingView
              style={{
                flex: 1,
                justifyContent: "flex-end",
                backgroundColor: "#061c1577",
              }}
              behavior={Platform.OS === "ios" ? "padding" : undefined}
            >
              <Pressable
                style={{ flex: 1 }}
                accessibilityLabel="Закрыть панель"
                onPress={() => edit(undefined)}
              />
              <View
                style={{
                  backgroundColor: c.card,
                  borderTopLeftRadius: 26,
                  borderTopRightRadius: 26,
                  height: "90%",
                  paddingHorizontal: 18,
                  paddingTop: 10,
                }}
              >
                <Editor
                  data={data}
                  draft={draft}
                  update={update}
                  close={() => edit(undefined)}
                />
              </View>
            </KeyboardAvoidingView>
          </GestureHandlerRootView>
        </Modal>
      )}
    </SafeAreaView>
  );
}
