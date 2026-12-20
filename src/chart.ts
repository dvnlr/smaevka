import { Entry, display } from "./model";

export const periods = [30, 90, 365, 0] as const;
export type Period = (typeof periods)[number];
const day = 86400000;
const months = "янв фев мар апр май июн июл авг сен окт ноя дек".split(" ");
type Scale = { unit: "day" | "week" | "month"; step: number; title: string };
const daily: Scale = { unit: "day", step: 1, title: "По дням" };
const weekly: Scale = { unit: "week", step: 1, title: "По неделям" };

function monthIndex(date: string) {
  return Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
}
function scaleFor(period: Period, first: string, last: string): Scale {
  const days = (Date.parse(last) - Date.parse(first)) / day + 1;
  if (period === 30 || (!period && days <= 30)) return daily;
  if (period === 90 || (!period && days <= 90)) return weekly;
  const span = monthIndex(last) - monthIndex(first) + 1;
  const step =
    span <= 14
      ? 1
      : span <= 40
        ? 3
        : span <= 78
          ? 6
          : 12 * Math.ceil(span / 156);
  const title =
    step === 1
      ? "По месяцам"
      : step === 3
        ? "По кварталам"
        : step === 6
          ? "По полугодиям"
          : step === 12
            ? "По годам"
            : "Периоды по " + step / 12 + " г.";
  return { unit: "month", step, title };
}
function bucket(date: string, scale: Scale) {
  if (scale.unit === "month") return Math.floor(monthIndex(date) / scale.step);
  const n = Date.parse(date) / day;
  // 1970-01-05 was Monday.
  return scale.unit === "week" ? Math.floor((n - 4) / 7) : n;
}
function describe(
  index: number,
  { unit, step }: Scale,
  first: string,
  last: string,
) {
  if (unit === "day") {
    const label = display(new Date(index * day).toISOString().slice(0, 10));
    return { label, tick: label.slice(0, 5) };
  }
  if (unit === "week") {
    const start = new Date((index * 7 + 4) * day).toISOString().slice(0, 10);
    const stop = new Date((index * 7 + 10) * day).toISOString().slice(0, 10);
    const a = start < first ? first : start,
      b = stop > last ? last : stop;
    return {
      label: a === b ? display(a) : display(a).slice(0, 5) + " – " + display(b),
      tick: display(a).slice(0, 5),
    };
  }
  const year = Math.floor((index * step) / 12),
    month = (index * step) % 12;
  const shortYear = "’" + String(year).slice(-2);
  if (step === 1)
    return {
      label: months[month] + " " + year,
      tick: months[month] + shortYear,
    };
  if (step < 12) {
    const n = month / step + 1;
    return {
      label: n + (step === 3 ? " кв. " : " полугодие ") + year,
      tick: n + (step === 3 ? "к" : "п") + shortYear,
    };
  }
  const label =
    step === 12 ? String(year) : year + "–" + (year + step / 12 - 1);
  return { label, tick: String(year) };
}

// Keep at most one accumulator per training day, regardless of set count.
export function summarize(
  entries: Entry[],
  exercise: string,
  period: Period,
  end: string,
) {
  const start = period
    ? new Date(Date.parse(end) - (period - 1) * day).toISOString().slice(0, 10)
    : "";
  const days = new Map<
    string,
    { weight: number; reps: number; volume: number }
  >();
  let first = end,
    last = "";
  for (const e of entries) {
    if (e.exercise !== exercise || e.date < start || e.date > end) continue;
    if (e.date < first) first = e.date;
    if (e.date > last) last = e.date;
    const d = days.get(e.date) ?? { weight: 0, reps: 0, volume: 0 };
    d.weight = Math.max(d.weight, e.grams);
    d.reps += e.reps;
    d.volume += e.reps * e.grams;
    days.set(e.date, d);
  }
  const scale = scaleFor(period, first, last || first);
  const groups = new Map<
    number,
    { weight: number; reps: number; volume: number; count: number }
  >();
  for (const [date, d] of days) {
    const index = bucket(date, scale);
    const g = groups.get(index) ?? { weight: 0, reps: 0, volume: 0, count: 0 };
    g.weight = Math.max(g.weight, d.weight);
    g.reps += d.reps;
    g.volume += d.volume;
    g.count++;
    groups.set(index, g);
  }
  const points = Array.from(groups, ([index, g]) => ({
    index,
    ...describe(index, scale, start || first, period ? end : last),
    count: g.count,
    values: [g.weight / 1000, g.reps / g.count, g.volume / (1000 * g.count)],
  })).sort((a, b) => a.index - b.index);
  return { points, scale, days: days.size };
}
