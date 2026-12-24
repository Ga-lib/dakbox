/** Adds calendar months. The 31st becomes the last day of a shorter month. */
export function addMonths(date: Date, months: number) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

/** What an upgrade costs today: the price difference for the part of the period that is left. */
export function upgradeCharge(oldCents: number, newCents: number, start: Date, end: Date, now: Date) {
  const total = end.getTime() - start.getTime();
  const left = Math.min(Math.max(end.getTime() - now.getTime(), 0), total);
  return total > 0 ? Math.max(0, Math.round(((newCents - oldCents) * left) / total)) : 0;
}
