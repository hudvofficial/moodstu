import { format, parseISO, isValid } from "date-fns";
import { DEFAULT_STUDIO_TIMEZONE } from "@/lib/studio-date";

export function documentDate(value: string) {
  // Date-only columns must not roll back one day on devices west of UTC.
  if (!value) return { date: "—", month: "0000" };
  const timestamp = parseISO(value);
  const day = value?.length > 10 && isValid(timestamp)
    ? parseISO(timestamp.toLocaleDateString("sv-SE", { timeZone: DEFAULT_STUDIO_TIMEZONE }))
    : timestamp;
  if (!isValid(day)) return { date: value || "—", month: "0000" };
  return {
    date: `Ngày ${format(day, "dd")} tháng ${format(day, "MM")} năm ${format(day, "yyyy")}`,
    month: format(day, "yyMM"),
  };
}

export function createdAt(value: string | null) {
  if (!value) return undefined;
  const date = parseISO(value);
  if (!isValid(date)) return undefined;
  return date.toLocaleString("en-GB", {
    timeZone: DEFAULT_STUDIO_TIMEZONE, dateStyle: "short", timeStyle: "short",
  }).replace(",", "");
}
