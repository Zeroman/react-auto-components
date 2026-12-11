export type AutoDateValue = string | number;

export interface DateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
}

const pad = (n: number) => (n < 10 ? `0${n}` : String(n));

export function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function toDayKey(year: number, month: number, day: number): number {
  return year * 10000 + month * 100 + day;
}

export function todayParts(): DateParts {
  const d = new Date();
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
  };
}

export function parseDateValue(
  raw: unknown,
  dateValue: "string" | "timestamp",
): DateParts | null {
  if (raw == null || raw === "") return null;
  if (dateValue === "timestamp" || typeof raw === "number") {
    const n = Number(raw);
    if (!Number.isFinite(n)) return null;
    const d = new Date(n);
    if (Number.isNaN(d.getTime())) return null;
    return {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate(),
      hour: d.getHours(),
      minute: d.getMinutes(),
    };
  }
  const s = String(raw).trim();
  const match =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?$/.exec(s);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysInMonth(year, month) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }
  return { year, month, day, hour, minute };
}

export function formatDisplay(
  raw: unknown,
  dateValue: "string" | "timestamp",
  showTime: boolean,
): string {
  if (raw == null || raw === "") return "";
  if (dateValue !== "timestamp" && typeof raw === "string") {
    return showTime ? raw.replace("T", " ") : raw.slice(0, 10);
  }
  const p = parseDateValue(raw, dateValue);
  if (!p) return "";
  const dateStr = `${p.year}-${pad(p.month)}-${pad(p.day)}`;
  return showTime ? `${dateStr} ${pad(p.hour)}:${pad(p.minute)}` : dateStr;
}

export function serializeParts(
  parts: DateParts,
  dateValue: "string" | "timestamp",
  showTime: boolean,
): AutoDateValue {
  if (dateValue === "timestamp") {
    return new Date(
      parts.year,
      parts.month - 1,
      parts.day,
      showTime ? parts.hour : 0,
      showTime ? parts.minute : 0,
      0,
      0,
    ).getTime();
  }
  const dateStr = `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
  return showTime ? `${dateStr}T${pad(parts.hour)}:${pad(parts.minute)}` : dateStr;
}

export interface CalendarCell {
  year: number;
  month: number;
  day: number;
  key: number;
  outside: boolean;
}

export function buildCalendarGrid(year: number, month: number): CalendarCell[] {
  const firstWeekday = new Date(year, month - 1, 1).getDay(); // 0 = Sun
  const currentDays = daysInMonth(year, month);
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevDays = daysInMonth(prevYear, prevMonth);
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  const cells: CalendarCell[] = [];
  for (let i = firstWeekday - 1; i >= 0; i--) {
    const day = prevDays - i;
    cells.push({
      year: prevYear,
      month: prevMonth,
      day,
      key: toDayKey(prevYear, prevMonth, day),
      outside: true,
    });
  }
  for (let d = 1; d <= currentDays; d++) {
    cells.push({
      year,
      month,
      day: d,
      key: toDayKey(year, month, d),
      outside: false,
    });
  }
  const remaining = 42 - cells.length;
  for (let d = 1; d <= remaining; d++) {
    cells.push({
      year: nextYear,
      month: nextMonth,
      day: d,
      key: toDayKey(nextYear, nextMonth, d),
      outside: true,
    });
  }
  return cells;
}

export function addDays(parts: DateParts, delta: number): DateParts {
  const d = new Date(
    parts.year,
    parts.month - 1,
    parts.day + delta,
    parts.hour,
    parts.minute,
  );
  return {
    year: d.getFullYear(),
    month: d.getMonth() + 1,
    day: d.getDate(),
    hour: d.getHours(),
    minute: d.getMinutes(),
  };
}
