import assert from "node:assert/strict";
import test from "node:test";
import { catalogParams, priceRangeIssue, readCatalogFilters } from "../src/store/catalogFilters.js";
import { clampQuantity, specificationRows } from "../src/store/productSpecs.js";

test("conserva filtros combinados en la URL y vuelve a la página inicial al editarlos", () => {
  const applied = readCatalogFilters(new URLSearchParams(
    "q=Teclado&categoria=3&marca=Ejemplo&precioMin=20.50&precioMax=90&disponibilidad=disponible&oferta=true&orden=precio_desc&pagina=3",
  ));
  const emitted = catalogParams(applied, { precioMax: "100" });
  assert.equal(emitted.has("pagina"), false);
  assert.deepEqual(readCatalogFilters(emitted), { ...applied, precioMax: "100", pagina: 1 });
  assert.equal(catalogParams(applied, { pagina: 4 }).get("pagina"), "4");
});

test("rechaza rangos invertidos y sanea valores de URL fuera del contrato", () => {
  const invalid = readCatalogFilters(new URLSearchParams("pagina=0&categoria=-1&precioMax=1e6&orden=otro&disponibilidad=otro"));
  assert.deepEqual([invalid.pagina, invalid.categoria, invalid.precioMax, invalid.orden, invalid.disponibilidad],
    [1, "", "", "recientes", ""]);
  assert.match(priceRangeIssue("99", "90"), /mínimo/);
  assert.match(priceRangeIssue("1.001", ""), /decimales/);
  assert.equal(priceRangeIssue("0", "99.99"), "");
});

test("muestra especificaciones anidadas como campos legibles", () => {
  assert.deepEqual(specificationRows({
    dimensiones: { anchoCm: 18, negro: false },
    conexiones: ["USB", "Bluetooth"], tarjetas: [{ capacidad: 128 }],
    _interna: true, etiquetas: ["oculta"], ausente: null,
  }).map(({ label, value }) => [label, value]), [
    ["Dimensiones · Ancho Cm", "18"], ["Dimensiones · Negro", "No"],
    ["Conexiones", "USB, Bluetooth"], ["Tarjetas 1 · Capacidad", "128"],
  ]);
});

test("limita la cantidad consultada a las existencias enteras", () => {
  assert.equal(clampQuantity("2.8", 5), 2);
  assert.equal(clampQuantity(100, 5), 5);
  assert.equal(clampQuantity("", 5), 1);
  assert.equal(clampQuantity(-4, 5), 1);
  assert.equal(clampQuantity(1, 0), 0);
});
