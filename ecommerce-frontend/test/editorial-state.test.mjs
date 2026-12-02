import test from "node:test";
import assert from "node:assert/strict";
import { editorialState } from "../src/store/editorialState.js";

test("la portada espera al CMS antes de elegir el carrusel publicado o el respaldo", () => {
  const data = [{ tipo: "CARRUSEL" }];
  assert.equal(editorialState({ loading: true }), "loading");
  assert.equal(editorialState({ loading: true, data }), "loading");
  assert.equal(editorialState({ data }), "published");
  assert.equal(editorialState({ data: null }), "fallback");
  assert.equal(editorialState({ data: [{ tipo: "BANNER_INTERMEDIO" }] }), "fallback");
  assert.equal(editorialState({ error: new Error("Sin conexión") }), "fallback");
  assert.equal(editorialState({ data }, true), "fallback");
});
