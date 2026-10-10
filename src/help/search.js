import Fuse from "fuse.js";
export const normalize = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
export const helpIndex = (content) =>
  new Fuse(
    content.categories.flatMap((category) =>
      category.questions
        .filter((q) => q.active)
        .sort((a, b) => a.order - b.order)
        .map((q) => ({
          ...q,
          category: category.name,
          categoryId: category.id,
          title: normalize(q.question),
          body: normalize(q.answer),
          terms: q.keywords.map(normalize),
        })),
    ),
    {
      keys: [
        { name: "title", weight: 2 },
        "body",
        { name: "terms", weight: 2 },
      ],
      threshold: 0.4,
      ignoreLocation: true,
      includeMatches: true,
    },
  );
export function officeOpen(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Mexico_City",
    weekday: "short",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const weekday = parts.find((p) => p.type === "weekday").value,
    hour = Number(parts.find((p) => p.type === "hour").value);
  return weekday !== "Sun" && hour >= 9 && hour < 18;
}
export const supportUrl = (user, section, missingQuery = "") =>
  "https://wa.me/525612033478?text=" +
  encodeURIComponent(
    `Hola, necesito ayuda con VigilaTeh. Usuario: ${user || "Usuario"}. Pantalla: ${section}${missingQuery ? `. Busqué sin encontrar: ${missingQuery.slice(0, 160)}` : ""}`,
  );
