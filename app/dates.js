// Calendar dates as "YYYY-MM-DD" strings. They compare correctly as text.

const DAY = 86_400_000;

export function isDate(s) {
  const m = typeof s === "string" && /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m || +m[1] < 1900) return false;
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().startsWith(s);
}

const utc = (s) => Date.parse(`${s}T00:00:00Z`);

/** Today on the user's own clock. */
export function today(now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export const addDays = (date, days) => new Date(utc(date) + days * DAY).toISOString().slice(0, 10);

/** Whole days from `from` to `to` (negative when `to` is earlier). */
export const daysBetween = (from, to) => Math.round((utc(to) - utc(from)) / DAY);

/** DD/MM/YYYY for people. */
export const showDate = (date) => date.split("-").reverse().join("/");
