import type { IanaTimezone, ShortTimezone } from "./types/trip";

export const TIMEZONE_META: Record<
  IanaTimezone,
  { short: ShortTimezone; label: string; offsetHours: number; offsetIso: string }
> = {
  "Asia/Jakarta": {
    short: "WIB",
    label: "WIB (UTC+7)",
    offsetHours: 7,
    offsetIso: "+07:00",
  },
  "Asia/Makassar": {
    short: "WITA",
    label: "WITA (UTC+8)",
    offsetHours: 8,
    offsetIso: "+08:00",
  },
  "Asia/Jayapura": {
    short: "WIT",
    label: "WIT (UTC+9)",
    offsetHours: 9,
    offsetIso: "+09:00",
  },
};

export const TIMEZONE_OPTIONS: { value: IanaTimezone; label: string; short: ShortTimezone }[] = [
  { value: "Asia/Jakarta", label: "WIB (Jakarta, Jawa, Sumatera)", short: "WIB" },
  { value: "Asia/Makassar", label: "WITA (Bali, NTT, Sulawesi)", short: "WITA" },
  { value: "Asia/Jayapura", label: "WIT (Maluku, Papua)", short: "WIT" },
];

export function shortToIanaTimezone(short?: ShortTimezone): IanaTimezone {
  if (short === "WITA") return "Asia/Makassar";
  if (short === "WIT") return "Asia/Jayapura";
  return "Asia/Jakarta";
}

export function getShortTimezone(tz: IanaTimezone): ShortTimezone {
  return TIMEZONE_META[tz].short;
}

// Convert wall-clock date + time in an Indonesian fixed-offset zone to UTC ISO string.
export function localWallTimeToUtcIso(
  dateYmd: string,
  timeHm: string,
  timezone: IanaTimezone
): string {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(dateYmd) ? dateYmd : "2026-12-22";
  const safeTime = /^\d{2}:\d{2}$/.test(timeHm) ? timeHm : "09:00";
  const offset = TIMEZONE_META[timezone].offsetIso;
  const parsed = new Date(`${safeDate}T${safeTime}:00${offset}`);
  if (Number.isNaN(parsed.getTime())) {
    return new Date(`${safeDate}T02:00:00.000Z`).toISOString();
  }
  return parsed.toISOString();
}

export function utcIsoToLocalParts(
  utcIso: string,
  timezone: IanaTimezone
): { dateYmd: string; timeHm: string; tzShort: ShortTimezone } {
  const date = new Date(utcIso);
  if (Number.isNaN(date.getTime())) {
    return {
      dateYmd: "2026-12-22",
      timeHm: "09:00",
      tzShort: TIMEZONE_META[timezone].short,
    };
  }

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";

  return {
    dateYmd: `${get("year")}-${get("month")}-${get("day")}`,
    timeHm: `${get("hour")}:${get("minute")}`,
    tzShort: TIMEZONE_META[timezone].short,
  };
}

export function formatLocalTime(utcIso: string, timezone: IanaTimezone): string {
  const { timeHm, tzShort } = utcIsoToLocalParts(utcIso, timezone);
  return `${timeHm} ${tzShort}`;
}

const MONTH_SHORT_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
];

export function formatShortDateId(dateYmd: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd);
  if (!match) return dateYmd;
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);
  return `${day} ${MONTH_SHORT_ID[monthIdx] ?? match[2]}`;
}

export function formatLocalDateTime(
  utcIso: string,
  timezone: IanaTimezone
): string {
  const { dateYmd, timeHm, tzShort } = utcIsoToLocalParts(utcIso, timezone);
  return `${formatShortDateId(dateYmd)} · ${timeHm} ${tzShort}`;
}

export function addDaysToYmd(dateYmd: string, addDays: number): string {
  const base = new Date(`${dateYmd}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return dateYmd;
  base.setUTCDate(base.getUTCDate() + addDays);
  return base.toISOString().slice(0, 10);
}

// Pure UTC epoch difference so cross-zone flights (e.g. 10:00 WIB -> 13:20 WITA)
// return 140 minutes (2 jam 20 menit), never 200 minutes.
export function calculateDurationMinutes(
  startUtcIso: string,
  endUtcIso: string
): number {
  const startMs = Date.parse(startUtcIso);
  const endMs = Date.parse(endUtcIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return 0;
  return Math.round((endMs - startMs) / 60000);
}

export function formatDurationLabel(minutes: number): string {
  if (minutes < 0) return "Periksa jam tiba";
  if (minutes === 0) return "0 menit";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `${mins} menit`;
  if (mins === 0) return `${hours} jam`;
  return `${hours} jam ${mins} menit`;
}

export function getTimezoneShiftLabel(
  originTz: IanaTimezone,
  destTz: IanaTimezone
): string | null {
  const diff =
    TIMEZONE_META[destTz].offsetHours - TIMEZONE_META[originTz].offsetHours;
  if (diff === 0) return null;
  const sign = diff > 0 ? "+" : "";
  return `${sign}${diff} jam ke ${TIMEZONE_META[destTz].short}`;
}
