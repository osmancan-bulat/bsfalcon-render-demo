// The review uses the browser's calendar. The published demo and fixtures keep their scenario date.
export const SCENARIO_DAY = "2026-11-15";
export const SCENARIO_TIME = `${SCENARIO_DAY}T12:00`;
export let operatingDay = SCENARIO_DAY;
export let operatingTime = SCENARIO_TIME;

export function syncOperatingClock(now = new Date()) {
  const pad = (n: number) => String(n).padStart(2, "0");
  operatingDay = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  operatingTime = `${operatingDay}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return operatingDay;
}
