import bundledContent from "./content.json";
import { validContent } from "./contentLoader";
export const defaultSupport = {
  support_whatsapp: "+525612033478",
  support_hours: "Lunes a sábado, 9:00 a 18:00",
  support_email: "",
};
const key = "vigilateh:help-api-v1",
  lifetime = 300000;
let pending;
export function cachedHelp() {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    if (validContent(value?.content)) return value;
  } catch {
    /* Storage is optional. */
  }
  return { content: { ...bundledContent, settings: defaultSupport }, at: 0 };
}
export function invalidateHelp() {
  try {
    const value = cachedHelp();
    localStorage.setItem(key, JSON.stringify({ ...value, at: 0 }));
  } catch {
    /* optional cache */
  }
  window.dispatchEvent(new Event("vigilateh:help-updated"));
}
export async function loadHelp() {
  const cached = cachedHelp();
  if (Date.now() - cached.at < lifetime) return cached.content;
  if (pending) return pending;
  pending = (async () => {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch("/api/help/content", {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!response.ok) throw new Error("help_unavailable");
      const content = await response.json();
      if (!validContent(content)) throw new Error("invalid_help_content");
      try {
        localStorage.setItem(key, JSON.stringify({ content, at: Date.now() }));
      } catch {
        /* optional cache */
      }
      return content;
    } catch {
      return cached.content;
    } finally {
      clearTimeout(timer);
      pending = undefined;
    }
  })();
  return pending;
}
