import { useEffect, useState } from "react";
import { StorageAccessFramework as SAF } from "expo-file-system/legacy";
import { Alert, TextInput, Platform, Keyboard } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Picker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";
import { Diary, display, validate, repeatedImport } from "./model";
import { Action, Card, Link, T, useColors } from "./ui";
import { Remote } from "./backup";
import * as disk from "./cloud";
import { db } from "./db";
const stamp = (time: number) => new Date(time).toLocaleString("ru-RU");
function summary(d: Diary) {
  const dates = [...new Set(d.entries.map((e) => e.date))].sort();
  return (
    (dates.length
      ? display(dates[0]) + " — " + display(dates.at(-1)!) + "\n"
      : "") +
    dates.length +
    " дн. · " +
    d.entries.length +
    " зап. · " +
    d.exercises.length +
    " упр."
  );
}
export function Settings({
  data,
  finish,
  cloudOnly = false,
}: {
  data?: Diary;
  finish: (d: Diary) => void;
  cloudOnly?: boolean;
}) {
  const c = useColors(),
    [client, id] = useState(disk.client()),
    [busy, set] = useState(false),
    [files, show] = useState<Remote[]>([]);
  const [pending, waitForCode] = useState(false);
  const [code, setCode] = useState("");
  useEffect(() => {
    let live = true;
    if (!disk.account())
      disk
        .pendingClient()
        .then((value) => {
          if (live && value) {
            id(value);
            waitForCode(true);
          }
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const [, refresh] = useState(0);
  useEffect(() => disk.watchSync(() => refresh((n) => n + 1)), []);
  const sync = disk.status(),
    name = disk.account();
  async function run(fn: () => Promise<unknown>) {
    if (busy) return;
    set(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert(
        "Не удалось завершить",
        e instanceof Error ? e.message : "Попробуй ещё раз.",
      );
    } finally {
      set(false);
    }
  }
  async function send() {
    if (!data) return false;
    if (Platform.OS === "android") {
      const dir = await SAF.requestDirectoryPermissionsAsync();
      if (!dir.granted) return false;
      const dest = await SAF.createFileAsync(
        dir.directoryUri,
        "smaevka-" + Date.now(),
        "application/json",
      );
      await SAF.writeAsStringAsync(dest, JSON.stringify(data));
      if ((await SAF.readAsStringAsync(dest)) !== JSON.stringify(data))
        throw Error("Не удалось проверить сохранённый файл.");
      return true;
    }
    const file = new File(Paths.cache, "smaevka-" + Date.now() + ".json");
    file.create();
    file.write(JSON.stringify(data));
    try {
      await shareAsync(file.uri, {
        mimeType: "application/json",
        UTI: "public.json",
      });
    } finally {
      if (file.exists) file.delete();
    }
    return true;
  }
  function exportFile(after?: () => void) {
    Alert.alert(
      "Сохранить JSON?",
      "Файл содержит личные данные в открытом виде. Сохрани его в надёжном месте.",
      [
        { text: "Отмена" },
        {
          text: "Продолжить",
          onPress: () =>
            run(async () => {
              if (await send()) {
                if (after) after();
                else if (Platform.OS === "android")
                  Alert.alert("Файл сохранён");
              }
            }),
        },
      ],
    );
  }
  function preview(d: Diary, head?: string) {
    validate(d);
    const original = d.kind === "import";
    if (original && (data?.entries.length || db.get("imported")))
      throw Error("Перенос доступен только один раз в пустой дневник.");
    const apply = () => run(async () => finish(await disk.install(d, head)));
    const repeated = repeatedImport(d);
    const warning = original
      ? "\n\nКоличество считаем повторами." +
        (repeated
          ? ` ${repeated.name} · ${display(repeated.date)}. Сохранены обе записи — ${repeated.results}.`
          : "")
      : "";
    const replace = () =>
      Alert.alert(
        "Заменить дневник?",
        "Текущие записи на телефоне будут заменены.",
        [
          { text: "Отмена" },
          { text: "Заменить", style: "destructive", onPress: apply },
        ],
      );
    Alert.alert(
      original ? "Перенести историю?" : "Восстановить дневник?",
      summary(d) +
        warning +
        (data ? "\n\nСейчас на телефоне\n" + summary(data) : ""),
      data && !original
        ? [
            { text: "Отмена" },
            { text: "Сохранить текущий", onPress: () => exportFile(replace) },
            { text: "Далее", onPress: replace },
          ]
        : [{ text: "Отмена" }, { text: "Перенести", onPress: apply }],
    );
  }
  async function pick() {
    const r = await Picker.getDocumentAsync({
      copyToCacheDirectory: true,
      type: "*/*",
    });
    if (r.canceled) return;
    const f = new File(r.assets[0].uri);
    try {
      preview(JSON.parse(await f.text()));
    } finally {
      if (f.exists && f.uri.startsWith(Paths.cache.uri)) f.delete();
    }
  }
  async function begin() {
    Keyboard.dismiss();
    const url = await disk.requestCode(client.trim());
    setCode("");
    waitForCode(true);
    try {
      const tabs =
        Platform.OS === "android"
          ? await WebBrowser.getCustomTabsSupportingBrowsersAsync()
          : undefined;
      const browserPackage =
        tabs?.preferredBrowserPackage ??
        tabs?.servicePackages.find((pkg) => tabs.browserPackages.includes(pkg));
      await WebBrowser.openBrowserAsync(url, {
        browserPackage,
        createTask: false,
        showInRecents: false,
        showTitle: true,
        enableDefaultShareMenuItem: false,
        toolbarColor: "#12382d",
        dismissButtonStyle: "close",
      });
    } catch {
      await disk.cancelCode();
      waitForCode(false);
      throw Error(
        "Не удалось открыть вкладку Яндекса. Проверь, что на телефоне включён браузер с поддержкой Custom Tabs.",
      );
    }
  }
  async function connect() {
    Keyboard.dismiss();
    const items = await disk.confirmCode(code);
    setCode("");
    waitForCode(false);
    show(items);
    if (!items.length) {
      if (data) await disk.sync(true);
      else
        Alert.alert(
          "На Диске пока нет копий",
          "Вернись и выбери перенос из файла или пустой дневник.",
        );
    }
  }
  return (
    <>
      {!cloudOnly && (
        <>
          {data && (
            <Card>
              <T size={20} bold>
                На телефоне
              </T>
              <T muted>{summary(data)}</T>
              <Action label="Экспортировать JSON" run={() => exportFile()} />
            </Card>
          )}
          <Action
            label={data ? "Открыть файл" : "Перенести из файла"}
            secondary={!!data}
            run={() => run(pick)}
          />
        </>
      )}
      {(cloudOnly || data) && (
        <Card>
          <T size={21} bold>
            Яндекс Диск
          </T>
          {busy && <T color={c.green}>Выполняется…</T>}
          {name ? (
            <>
              <T bold>{name}</T>
              <T muted>
                {sync.at
                  ? "Последняя копия · " + stamp(sync.at)
                  : "Ещё нет подтверждённой копии"}
              </T>
              {data && (
                <T>
                  {sync.version === data.version
                    ? "Все изменения сохранены"
                    : sync.queued
                      ? "Копия в очереди"
                      : "Есть изменения только на телефоне"}
                </T>
              )}
              {sync.error && <T color={c.danger}>{sync.error}</T>}
              {sync.blocked ? (
                <>
                  <T>
                    Найдены другие копии. Выбери версию или начни отдельный
                    дневник.
                  </T>
                  <Action
                    secondary
                    label="Создать отдельный дневник"
                    run={() =>
                      run(async () => {
                        const d = await disk.separate();
                        finish(d);
                        await disk.sync(true);
                      })
                    }
                  />
                </>
              ) : (
                data && (
                  <Action
                    label="Сделать копию сейчас"
                    run={() => run(() => disk.sync(true))}
                  />
                )
              )}
              <Action
                secondary
                label="Восстановить с Диска"
                run={() =>
                  run(async () => {
                    const a = await disk.list();
                    show(a);
                    if (!a.length) Alert.alert("Копий пока нет");
                  })
                }
              />
              {files.map((f) => (
                <Link
                  key={f.name}
                  label={
                    stamp(f.time) +
                    " · " +
                    f.count +
                    " зап. · " +
                    f.diary.slice(0, 6)
                  }
                  run={() =>
                    run(async () => {
                      try {
                        preview(
                          await disk.download(f),
                          files.find((a) => a.diary === f.diary)?.name,
                        );
                      } catch {
                        throw Error(
                          "Не удалось проверить файл. Попробуй предыдущую копию или проверь сеть.",
                        );
                      }
                    })
                  }
                />
              ))}
              <Link
                danger
                label="Отключить"
                run={() =>
                  run(async () => {
                    await disk.disconnect();
                    show([]);
                  })
                }
              />
            </>
          ) : (
            <>
              <T muted>
                Копирование при изменениях примерно раз в сутки через Wi-Fi или
                мобильную сеть. На Диске остаются 7 версий.
              </T>
              {pending ? (
                <>
                  <T bold>Код подтверждения</T>
                  <T muted>
                    Скопируй код Яндекса, закрой вкладку крестиком и вставь код
                    ниже. Он действует 10 минут.
                  </T>
                  <TextInput
                    accessibilityLabel="Код Яндекса"
                    autoCapitalize="none"
                    autoCorrect={false}
                    secureTextEntry
                    style={{
                      color: c.ink,
                      backgroundColor: c.bg,
                      padding: 14,
                      borderRadius: 14,
                      fontSize: 18,
                    }}
                    placeholderTextColor={c.dim}
                    placeholder="Код Яндекса"
                    value={code}
                    onChangeText={setCode}
                    onSubmitEditing={() => run(connect)}
                  />
                  <Action label="Подтвердить код" run={() => run(connect)} />
                  <Link label="Получить новый код" run={() => run(begin)} />
                  <Link
                    label="Отменить вход"
                    run={() =>
                      run(async () => {
                        await disk.cancelCode();
                        setCode("");
                        waitForCode(false);
                      })
                    }
                  />
                </>
              ) : (
                <>
                  <T muted>
                    Введи Client ID приложения для доступа к API. Яндекс покажет
                    код во вкладке поверх дневника.
                  </T>
                  <TextInput
                    accessibilityLabel="Client ID"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={{
                      color: c.ink,
                      backgroundColor: c.bg,
                      padding: 14,
                      borderRadius: 14,
                      fontSize: 16,
                    }}
                    placeholderTextColor={c.dim}
                    placeholder="Client ID"
                    value={client}
                    onChangeText={id}
                  />
                  <Action label="Подключить Диск" run={() => run(begin)} />
                </>
              )}
            </>
          )}
          <T muted size={14}>
            Если потерять телефон до успешного копирования, последние изменения
            будут потеряны.
          </T>
        </Card>
      )}
    </>
  );
}
