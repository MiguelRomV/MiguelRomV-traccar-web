export function newestEvents(items) {
  return [...items].sort(
    (a, b) =>
      (Date.parse(b.eventTime) || 0) - (Date.parse(a.eventTime) || 0) ||
      Number(b.id) - Number(a.id),
  );
}
