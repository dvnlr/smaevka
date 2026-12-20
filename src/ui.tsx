import { View, Text, Pressable, useColorScheme, ViewStyle } from "react-native";
import { ReactNode } from "react";
import { Button } from "heroui-native";
import { Calendar, LocaleConfig } from "react-native-calendars";
import { today } from "./model";
export const useColors = () =>
  useColorScheme() === "dark"
    ? {
        bg: "#101614",
        card: "#1c2521",
        ink: "#f4faf6",
        dim: "#aabbb3",
        line: "#324039",
        green: "#56daa4",
        soft: "#193d30",
        danger: "#ff9284",
      }
    : {
        bg: "#f3f6f3",
        card: "#ffffff",
        ink: "#13261f",
        dim: "#576e63",
        line: "#e0e9e3",
        green: "#007653",
        soft: "#dcf5e9",
        danger: "#b83027",
      };
export const row: ViewStyle = {
  flexDirection: "row",
  alignItems: "center",
  gap: 10,
};
export function T({
  children,
  size = 16,
  bold,
  color,
  muted,
}: {
  children: ReactNode;
  size?: number;
  bold?: boolean;
  color?: string;
  muted?: boolean;
}) {
  const c = useColors();
  return (
    <Text
      style={{
        color: color ?? (muted ? c.dim : c.ink),
        fontSize: size,
        fontWeight: bold ? "700" : "400",
        fontVariant: ["tabular-nums"],
      }}
    >
      {children}
    </Text>
  );
}
export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle;
}) {
  const c = useColors();
  return (
    <View
      style={{
        backgroundColor: c.card,
        borderRadius: 22,
        padding: 18,
        gap: 12,
        ...style,
      }}
    >
      {children}
    </View>
  );
}
export function Action({
  label,
  run,
  secondary = false,
}: {
  label: string;
  run: () => void;
  secondary?: boolean;
}) {
  const c = useColors();
  return (
    <Button
      onPress={run}
      style={{
        backgroundColor: secondary ? c.soft : "#007653",
        minHeight: 54,
        height: "auto",
        borderRadius: 17,
        paddingVertical: 14,
      }}
    >
      <T bold color={secondary ? c.green : "white"}>
        {label}
      </T>
    </Button>
  );
}
export function Link({
  label,
  run,
  danger = false,
}: {
  label: string;
  run: () => void;
  danger?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={run}
      style={{ minHeight: 44, justifyContent: "center" }}
    >
      <T color={danger ? c.danger : c.green} bold>
        {label}
      </T>
    </Pressable>
  );
}
const monthNames =
  "Январь Февраль Март Апрель Май Июнь Июль Август Сентябрь Октябрь Ноябрь Декабрь".split(
    " ",
  );
LocaleConfig.locales.ru = {
  monthNames,
  monthNamesShort: monthNames.map((x) => x.slice(0, 3)),
  dayNames:
    "Воскресенье Понедельник Вторник Среда Четверг Пятница Суббота".split(" "),
  dayNamesShort: "Вс Пн Вт Ср Чт Пт Сб".split(" "),
  today: "Сегодня",
};
LocaleConfig.defaultLocale = "ru";
export function Dates({
  date,
  select,
  dates = [],
}: {
  date: string;
  select: (s: string) => void;
  dates?: string[];
}) {
  const c = useColors();
  return (
    <Calendar
      key={c.bg + date.slice(0, 7)}
      current={date}
      firstDay={1}
      maxDate={today()}
      hideExtraDays
      enableSwipeMonths
      onDayPress={(d) => select(d.dateString)}
      markedDates={{
        ...Object.fromEntries(dates.map((x) => [x, { marked: true }])),
        [date]: {
          selected: true,
          marked: dates.includes(date),
          selectedColor: "#007653",
          dotColor: "white",
        },
      }}
      theme={{
        calendarBackground: c.card,
        arrowColor: c.green,
        monthTextColor: c.ink,
        dayTextColor: c.ink,
        todayTextColor: c.green,
        textSectionTitleColor: c.dim,
        textDisabledColor: c.dim + "88",
        dotColor: c.green,
        textMonthFontWeight: "700",
        textDayFontWeight: "500",
      }}
    />
  );
}
