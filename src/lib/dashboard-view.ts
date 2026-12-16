export function dashboardWeeks(monday: Date, day: Date, mobile: boolean, view: string | undefined, weekend: boolean): Date[][] {
  if (mobile && view !== "week") return [[day]];
  return Array.from({ length: mobile ? 1 : 4 }, (_, week) =>
    Array.from({ length: weekend ? 7 : 5 }, (_, i) => {
      const date = new Date(monday);
      date.setDate(date.getDate() + week * 7 + i);
      return date;
    }),
  );
}