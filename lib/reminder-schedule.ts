export const REMINDER_LEADS = [1, 3, 7, 15, 30] as const;
export const REMINDER_REPEATS = ["none", "daily", "weekly", "monthly", "yearly"] as const;
export type ReminderRepeat = typeof REMINDER_REPEATS[number];
export const isReminderTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** Monthly and yearly schedules keep their original day when a shorter month intervenes. */
export function nextReminderDate(due: string, repeat: Exclude<ReminderRepeat, "none">, anchor: number, after: string) {
  const next = new Date(`${due}T12:00:00Z`);
  const cutoff = due > after ? due : after;
  if (repeat === "daily" || repeat === "weekly") {
    const step = repeat === "daily" ? 1 : 7;
    const days = Math.floor((Date.parse(`${cutoff}T12:00:00Z`) - next.getTime()) / 86400000);
    next.setUTCDate(next.getUTCDate() + step * (Math.floor(days / step) + 1));
    return next.toISOString().slice(0, 10);
  }
  const step = repeat === "monthly" ? 1 : 12;
  do {
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + step);
    const monthEnd = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(anchor, monthEnd));
  } while (next.toISOString().slice(0, 10) <= cutoff);
  return next.toISOString().slice(0, 10);
}
