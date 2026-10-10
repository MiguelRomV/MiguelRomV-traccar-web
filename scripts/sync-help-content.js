import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync(new URL("../public/help/", import.meta.url), { recursive: true });
copyFileSync(
  new URL("../src/help/content.json", import.meta.url),
  new URL("../public/help/content.json", import.meta.url),
);
