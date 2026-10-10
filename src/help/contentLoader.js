export function validContent(value) {
  const ids = new Set();
  return (
    Array.isArray(value?.categories) &&
    value.categories.length > 0 &&
    value.categories.length <= 30 &&
    value.categories.every(
      (c) =>
        typeof c.id === "string" &&
        typeof c.name === "string" &&
        Array.isArray(c.questions) &&
        c.questions.length <= 100 &&
        c.questions.every((q) => {
          if (
            typeof q.id !== "string" ||
            ids.has(q.id) ||
            typeof q.question !== "string" ||
            typeof q.answer !== "string" ||
            !Array.isArray(q.keywords) ||
            !q.keywords.every((k) => typeof k === "string") ||
            typeof q.active !== "boolean" ||
            !Number.isFinite(q.order)
          )
            return false;
          ids.add(q.id);
          return true;
        }),
    )
  );
}
export const anonymousQuery = (value) =>
  value
    .slice(0, 160)
    .replace(
      /https?:\/\/\S+|\b\S+@\S+\b|\b[a-f0-9]{24,}\b|\b\d[\d\s()+-]{6,}\d\b/gi,
      "[dato omitido]",
    )
    .trim();
// Browser-local, bounded aggregates; never include account, IP or session IDs.
export function recordHelpMetric(kind, value) {
  try {
    const key = "vigilateh:help-metrics",
      data = JSON.parse(localStorage.getItem(key) || "{}");
    const label = kind === "missing" ? anonymousQuery(value) : value;
    const bucket =
      new Date().toISOString().slice(0, 7) + ":" + kind + ":" + label;
    data[bucket] = (data[bucket] || 0) + 1;
    localStorage.setItem(
      key,
      JSON.stringify(Object.fromEntries(Object.entries(data).slice(-200))),
    );
  } catch {
    /* Help remains available when browser storage is disabled. */
  }
}
