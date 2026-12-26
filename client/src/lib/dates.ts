type DateInput = Date | string | number | null | undefined;

const formatter = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat("en-US", options);
  return (date: DateInput, missing = "—"): string => {
    const value = date == null || date === "" ? null : new Date(date);
    return value && !isNaN(value.getTime()) ? format.format(value) : missing;
  };
};

/** Dec 5, 2026 */
export const formatDay = formatter({ month: "short", day: "numeric", year: "numeric" });
/** Dec 5, 10:00 PM */
export const formatDayTime = formatter({ month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
/** Dec 5, 2026, 10:00 PM */
export const formatDateTime = formatter({ month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Negative once the moment has passed. */
export const hoursUntil = (date: Date | string): number => (new Date(date).getTime() - Date.now()) / 3_600_000;

export const timeAgo = (date: Date | string): string => {
  const minutes = Math.floor(-hoursUntil(date) * 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
};

export const greeting = (): string => {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
};

/** By number, as a lab group stores its day. */
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
