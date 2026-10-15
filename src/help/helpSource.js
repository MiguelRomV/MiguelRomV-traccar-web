import bundledContent from "./content.json";
import { validContent } from "./contentLoader";
export const defaultSupport = {
  support_whatsapp: "+525612033478",
  support_hours: "Lunes a sábado, 9:00 a 18:00",
  support_email: "",
};
const key = "vigilateh:help-api-v2";
let pending;
export function cachedHelp() {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (validContent(value?.content)) return value;
  } catch {
    /* Storage is optional. */
  }
  return {
    content: {
      ...bundledContent,
      categories: bundledContent.categories
        .map((c) => ({
          ...c,
          questions: c.questions.filter(
            (q) =>
              q.answer?.trim() &&
              !q.answer.trim().startsWith("[Contenido pendiente"),
          ),
        }))
        .filter((c) => c.questions.length),
      settings: defaultSupport,
    },
    etag: null,
  };
}
export function invalidateHelp() {
  try {
    const value = cachedHelp();
    localStorage.setItem(key, JSON.stringify({ ...value, etag: null }));
  } catch {
    /* optional cache */
  }
  window.dispatchEvent(new Event("vigilateh:help-updated"));
}
export async function loadHelp() {
  const cached = cachedHelp();
  if (pending) return pending;
  pending = (async () => {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch("/api/help/content", {
        signal: controller.signal,
        cache: "no-store",
        headers: cached.etag ? { "If-None-Match": cached.etag } : {},
      });
      if (response.status === 304) return cached.content;
      if (!response.ok) throw new Error("help_unavailable");
      const content = await response.json();
      if (!validContent(content)) throw new Error("invalid_help_content");
      try {
        localStorage.setItem(
          key,
          JSON.stringify({ content, etag: response.headers.get("ETag") }),
        );
      } catch {
        /* optional cache */
      }
      return content;
    } catch (error) {
      if (
        error instanceof TypeError ||
        ["AbortError", "TimeoutError"].includes(error.name)
      )
        return cached.content;
      return {
        categories: [],
        settings: cached.content.settings,
        unavailable: true,
      };
    } finally {
      clearTimeout(timer);
      pending = undefined;
    }
  })();
  return pending;
}
