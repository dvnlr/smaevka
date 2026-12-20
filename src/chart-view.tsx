import { useState } from "react";
import { Pressable, View } from "react-native";
import Svg, {
  Circle,
  Line,
  Polyline,
  Polygon,
  Defs,
  LinearGradient,
  Stop,
  Text as Label,
} from "react-native-svg";
import { summarize } from "./chart";
import { T, useColors, row } from "./ui";

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
export function Chart({
  summary,
  metric,
}: {
  summary: ReturnType<typeof summarize>;
  metric: number;
}) {
  const c = useColors();
  const [width, resize] = useState(280);
  const [selected, pick] = useState<number | null>(null);
  const { points, scale } = summary;
  const last = points.length - 1,
    active = selected ?? last;
  const current = points[active];
  const values = points.map((p) => p.values[metric]);
  const low = Math.min(...values),
    high = Math.max(...values);
  const ticks = low === high ? [low] : [low, (low + high) / 2, high];
  const left = Math.max(32, ...ticks.map((v) => fmt(v).length * 7 + 10)),
    plot = Math.max(1, width - left - 9);
  const xs = points.map((p) =>
    last
      ? left +
        (plot * (p.index - points[0].index)) /
          (points[last].index - points[0].index)
      : width / 2,
  );
  const y = (v: number) =>
    high === low ? 87 : 155 - (140 * (v - low)) / (high - low);
  const path = values.map((v, i) => xs[i] + "," + y(v)).join(" ");
  function nearest(x: number) {
    return xs.reduce(
      (best, value, i) =>
        Math.abs(value - x) < Math.abs(xs[best] - x) ? i : best,
      0,
    );
  }
  const middle = nearest(left + plot / 2);
  const markers =
    last === 0
      ? [0]
      : xs[middle] - left > 75 && width - xs[middle] > 80
        ? [0, middle, last]
        : [0, last];
  const value = fmt(current.values[metric]) + (metric === 1 ? " повт." : " кг");
  const label =
    metric === 0
      ? "Максимальный вес"
      : scale.unit === "day"
        ? metric === 1
          ? "Сумма повторов"
          : "Объём за день"
        : "Среднее за тренировочный день";
  return (
    <View
      style={{ gap: 8 }}
      onLayout={(e) => resize(e.nativeEvent.layout.width)}
    >
      <T muted size={14}>
        {scale.title} · {label}
      </T>
      <View
        style={{ ...row, justifyContent: "space-between", flexWrap: "wrap" }}
      >
        <T bold size={25}>
          {value}
        </T>
        <T muted size={14}>
          {current.label}
        </T>
      </View>
      <Pressable
        accessibilityLabel={scale.title + ", " + current.label + ", " + value}
        onPress={(e) => pick(nearest(e.nativeEvent.locationX))}
      >
        <Svg pointerEvents="none" width={width} height={196}>
          <Defs>
            <LinearGradient id="area" x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0" stopColor={c.green} stopOpacity=".22" />
              <Stop offset="1" stopColor={c.green} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          {ticks.map((v) => (
            <Line
              key={v}
              x1={left}
              x2={width}
              y1={y(v)}
              y2={y(v)}
              stroke={c.line}
              strokeDasharray="4 4"
            />
          ))}
          {ticks.map((v) => (
            <Label key={v} x={0} y={y(v) + 4} fontSize={11} fill={c.dim}>
              {fmt(v)}
            </Label>
          ))}
          {last > 0 && (
            <>
              <Polygon
                points={left + ",164 " + path + " " + (width - 9) + ",164"}
                fill="url(#area)"
              />
              <Polyline
                points={path}
                fill="none"
                stroke={c.green}
                strokeWidth={2.2}
                strokeLinejoin="round"
              />
            </>
          )}
          <Line
            x1={xs[active]}
            x2={xs[active]}
            y1={y(values[active])}
            y2={164}
            stroke={c.green}
            strokeDasharray="3 3"
            opacity={0.65}
          />
          {values.map((v, i) => (
            <Circle
              key={i}
              cx={xs[i]}
              cy={y(v)}
              r={i === active ? 6 : values.length > 15 ? 2 : 3.5}
              fill={c.green}
              stroke={c.card}
              strokeWidth={i === active ? 2 : 0}
            />
          ))}
          {markers.map((i) => (
            <Label
              key={i}
              x={
                !last
                  ? width / 2
                  : i === 0
                    ? left - 6
                    : i === last
                      ? width
                      : xs[i]
              }
              y={186}
              fontSize={11}
              textAnchor={
                !last
                  ? "middle"
                  : i === 0
                    ? "start"
                    : i === last
                      ? "end"
                      : "middle"
              }
              fill={c.dim}
            >
              {points[i].tick}
            </Label>
          ))}
        </Svg>
      </Pressable>
    </View>
  );
}
