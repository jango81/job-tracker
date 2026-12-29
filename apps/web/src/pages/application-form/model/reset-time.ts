/** When the daily counter resets, as a time in the user's time zone and format: "02:00". */
export function formatResetTime(resetsAt: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(resetsAt));
}
