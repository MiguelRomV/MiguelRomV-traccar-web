import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  helpIndex,
  normalize,
  officeOpen,
  supportUrl,
} from "../../src/help/search.js";
import { validContent, anonymousQuery } from "../../src/help/contentLoader.js";
const content = JSON.parse(
  readFileSync(new URL("../../src/help/content.json", import.meta.url), "utf8"),
);
test("Help search handles accents, case, keywords and typos across active content", () => {
  const index = helpIndex(content);
  for (const query of ["CORTAR MOTOR", "cortár mótor", "cortr motor"]) {
    const results = index.search(normalize(query));
    assert.equal(results[0].item.categoryId, "comandos");
    assert(results[0].matches.length > 0);
  }
  assert.equal(index.search("espejo")[0].item.categoryId, "espejos");
  assert.equal(index.search("cuenta espejo")[0].item.categoryId, "espejos");
  assert.equal(
    index.search("no puedo entrar")[0].item.question,
    "No puedo iniciar sesión",
  );
  assert.equal(
    content.categories.reduce((n, c) => n + c.questions.length, 0),
    34,
  );
  assert(validContent(content));
  assert(!validContent({ categories: [{ id: "bad" }] }));
  assert.equal(
    anonymousQuery(
      "correo prueba@example.test https://example.test/token 5512345678",
    ),
    "correo [dato omitido] [dato omitido] [dato omitido]",
  );
  assert.equal(index.search("zqvxnp0123456789").length, 0);
  assert.equal(content.categories.length, 7);
  assert(
    content.categories.every((c) =>
      c.questions.every((q) => q.answer.includes("Contenido pendiente")),
    ),
  );
});
test("Support URL includes only current user/screen and office hours use Mexico City", () => {
  const url = new URL(supportUrl("Cliente Álvarez", "/replay"));
  assert.equal(url.hostname, "wa.me");
  assert.equal(url.pathname, "/525612033478");
  assert(url.searchParams.get("text").includes("Cliente Álvarez"));
  assert(url.searchParams.get("text").includes("/replay"));
  assert(
    new URL(supportUrl("Cliente", "/", "tema sin respuesta")).searchParams
      .get("text")
      .includes("tema sin respuesta"),
  );
  assert(officeOpen(new Date("2026-10-10T15:00:00Z")));
  assert(!officeOpen(new Date("2026-10-11T15:00:00Z")));
  assert(!officeOpen(new Date("2026-10-11T00:00:00Z")));
});
